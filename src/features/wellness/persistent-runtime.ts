import type { KnowledgeCommand } from './knowledge.ts';
import { WellnessCoordinator, openingState, type OwnerDecision } from './coordinator.ts';
import { databaseName, decodeSession, openSessionStore, type SessionStore } from './persistence.ts';
import type { RuntimeHost, Snapshot } from './runtime.ts';

export type StorageStatus = 'preparing' | 'ready' | 'read-only' | 'unavailable';
export type WriterLock = (work: (writer: boolean) => Promise<void>) => Promise<void>;

export const browserWriterLock: WriterLock = async work => {
    if (!navigator.locks) return work(true); // The IndexedDB revision check still fences every commit.
    await navigator.locks.request(databaseName, {ifAvailable: true}, lock => work(Boolean(lock)));
};

/** Publishes only committed business state. The local workspace keeps its existing runtime. */
export class PersistentWellnessRuntime {
    private engine?: WellnessCoordinator;
    private store?: SessionStore;
    private cleanups: (() => void)[] = [];
    private closed = false;
    private suspended = false;
    private pending?: Promise<void>;
    private release?: () => void;
    private revision = 0;
    private last?: Snapshot;
    private readOnly = false;
    private failed = false;
    private host: RuntimeHost;
    private receive: (snapshot: Snapshot | null, wall: number, status: StorageStatus) => void;
    private open: () => Promise<SessionStore>;
    private lock: WriterLock;
    private rolloverEnabled: boolean;
    private ownerReviews: boolean;
    constructor(host: RuntimeHost, receive: PersistentWellnessRuntime['receive'],
        open = openSessionStore, lock = browserWriterLock, rolloverEnabled = true, ownerReviews = false) {
        this.host = host;
        this.receive = receive;
        this.open = open;
        this.lock = lock;
        this.rolloverEnabled = rolloverEnabled;
        this.ownerReviews = ownerReviews;
    }
    private publish(status: StorageStatus) {
        if (!this.closed) this.receive(this.last ?? null, this.host.read().wall, status);
    }
    private fail() {
        this.failed = true;
        this.engine?.dispose();
        this.publish('unavailable');
        this.release?.();
    }
    start() {
        if (this.closed || this.release) return;
        const lifetime = new Promise<void>(resolve => { this.release = resolve; });
        void this.lock(async writer => {
            if (this.closed) return;
            try {
                this.store = await this.open();
                if (this.closed) return;
                this.readOnly = !writer;
                await this.update(() => this.restore(writer));
                if (this.closed || this.failed) return;
                this.cleanups = [
                    this.host.every(() => { void this.update(() => this.advance()); }, 250),
                    this.host.listen('visibilitychange', () => {
                        this.engine?.resume();
                        void this.update(() => this.advance());
                    }),
                    this.host.listen('pagehide', () => { this.suspended = true; this.engine?.pause(); }),
                    this.host.listen('pageshow', () => { this.suspended = false; this.engine?.resume(); }),
                ];
                await lifetime;
            } finally {
                this.store?.close();
            }
        }).catch(() => this.fail());
    }
    private async update(action: () => Promise<void>) {
        if (this.pending || this.closed || this.failed) return;
        const operation = action().catch(() => this.fail());
        this.pending = operation;
        try { await operation; }
        finally { this.pending = undefined; }
    }
    private async restore(create: boolean, force = false): Promise<void> {
        const record = await this.store!.read();
        if (this.closed) return;
        if (record === undefined) {
            if (this.revision > 0) throw new Error('missing_session');
            if (!create) { this.publish('read-only'); return; }
            this.engine = new WellnessCoordinator(this.host, openingState(this.host.runId()));
            this.engine.initializeBusinessReset(this.host.read().wall);
            const revision = await this.store!.commit(0, this.engine.checkpoint());
            if (revision === null) { this.readOnly = true; return this.restore(false, true); }
            this.revision = revision;
        } else {
            const saved = await decodeSession(record);
            if (saved.revision < this.revision) throw new Error('stale_session');
            if (saved.revision === this.revision && !force) return;
            this.engine = WellnessCoordinator.restore(this.host, saved.state);
            this.revision = saved.revision;
        }
        if (create && !this.readOnly) {
            const wall = this.host.read().wall;
            const initialized = this.engine.initializeBusinessReset(wall);
            const reset = this.rolloverEnabled && this.engine.resetDailyBusiness(wall, () => this.host.runId());
            if (initialized || reset) {
                const revision = await this.store!.commit(this.revision, this.engine.checkpoint());
                if (revision === null) { this.readOnly = true; return this.restore(false, true); }
                this.revision = revision;
            }
        }
        if (this.ownerReviews) this.engine.enableOwnerReviews();
        this.engine.resume();
        this.last = this.engine.snapshot();
        this.publish(this.readOnly ? 'read-only' : 'ready');
    }
    private async advance() {
        if (this.suspended) return;
        if (this.readOnly) {
            if (this.host.read().visible) await this.restore(false, true);
            return;
        }
        const engine = this.engine!;
        const before = this.last!.active;
        const reset = this.host.read().visible && this.rolloverEnabled &&
            engine.resetDailyBusiness(this.host.read().wall, () => this.host.runId());
        if (!reset) engine.tickCycle(() => this.host.runId(), this.rolloverEnabled);
        let snapshot = engine.snapshot();
        if (snapshot.pause === 'clock_change' || snapshot.pause === 'throttled') {
            engine.resume();
            snapshot = engine.snapshot();
        }
        if (reset || snapshot.active !== before || snapshot.run !== this.last!.run) {
            const revision = await this.store!.commit(this.revision, engine.checkpoint());
            if (revision === null) {
                this.readOnly = true;
                await this.restore(false, true);
                return;
            }
            this.revision = revision;
        }
        this.last = snapshot;
        this.publish('ready');
    }
    async ownerDecision(command: OwnerDecision) {
        while (this.pending) await this.pending;
        if (!this.engine || this.readOnly || this.closed || this.failed || this.suspended)
            throw new Error('Open the active operations tab to record a decision.');
        let rejected: unknown;
        await this.update(async () => {
            try { this.engine!.ownerDecision(command); } catch (error) { rejected = error; return; }
            const revision = await this.store!.commit(this.revision, this.engine!.checkpoint());
            if (revision === null) { this.readOnly = true; await this.restore(false, true); return; }
            this.revision = revision; this.last = this.engine!.snapshot(); this.publish('ready');
        });
        if (rejected) throw rejected;
        if (this.failed || this.readOnly) throw new Error('The decision could not be saved.');
    }
    async knowledgeCommand(command: KnowledgeCommand) {
        while (this.pending) await this.pending;
        if (!this.engine || this.readOnly || this.closed || this.failed || this.suspended)
            throw new Error('Saved records are available to view only.');
        let rejected: unknown;
        await this.update(async () => {
            const engine = this.engine!;
            try { engine.knowledgeCommand(command); }
            catch (error) { rejected = error; }
            const revision = await this.store!.commit(this.revision, engine.checkpoint());
            if (revision === null) {
                this.readOnly = true;
                await this.restore(false, true);
                return;
            }
            this.revision = revision;
            this.last = engine.snapshot();
            this.publish('ready');
        });
        if (this.failed || this.readOnly) throw new Error('The decision could not be saved.');
        if (rejected) throw rejected;
    }
    stop() {
        this.closed = true;
        this.cleanups.forEach(clean => clean());
        this.engine?.dispose();
        const release = this.release;
        if (this.pending) void this.pending.finally(() => release?.());
        else release?.();
    }
}
