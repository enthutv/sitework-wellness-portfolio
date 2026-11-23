import type { KnowledgeCommand } from './knowledge.ts';
import { WellnessCoordinator, openingState } from './coordinator.ts';
import { browserClock, type Clock } from './clock.ts';
export type Snapshot = ReturnType<WellnessCoordinator['snapshot']>;
export interface RuntimeHost extends Clock {
    every(callback: () => void, ms: number): () => void;
    listen(event: 'visibilitychange' | 'pagehide' | 'pageshow', callback: () => void): () => void;
    runId(): string;
}
/** A layout owns exactly one runtime. No storage, singleton or business API calls. */
export class WellnessRuntime {
    private engine?: WellnessCoordinator;
    private cleanups: (() => void)[] = [];
    private stopped = true;
    private lastPublished = -Infinity;
    constructor(privateHost: RuntimeHost, receive: (snapshot: Snapshot, wall: number) => void, recoverAutomatically = false) { this.host = privateHost; this.receive = receive; this.recoverAutomatically = recoverAutomatically; }
    private readonly recoverAutomatically: boolean;
    private host: RuntimeHost;
    private receive: (snapshot: Snapshot, wall: number) => void;
    start() { if (!this.stopped)
        return; this.stopped = false; this.newRun(); this.cleanups = [this.host.every(() => this.observe(), 250), this.host.listen('visibilitychange', () => this.observe(true)), this.host.listen('pagehide', () => { this.engine?.dispose(); }), this.host.listen('pageshow', () => { if (this.engine?.snapshot().pause === 'disposed')
            this.newRun(); })]; }
    private publish() { if (this.engine && !this.stopped) {
        this.lastPublished = this.host.read().mono;
        let snapshot = this.engine.snapshot();
        // A public visitor cannot resume manually. Rebase the clock after a stall;
        // the rejected interval earns no eligible time and cannot generate work.
        if (this.recoverAutomatically && (snapshot.pause === 'throttled' || snapshot.pause === 'clock_change') && this.host.read().visible) {
            this.engine.resume();
            snapshot = this.engine.snapshot();
        }
        this.receive(snapshot, this.host.read().wall);
    } }
    private observe(force = false) { if (this.stopped)
        return; this.engine?.tick(); if (force || this.host.read().mono - this.lastPublished >= 1000)
        this.publish(); }
    knowledgeCommand(command: KnowledgeCommand) { this.engine?.knowledgeCommand(command); this.publish(); }
    pause() { this.engine?.pause(); this.publish(); }
    resume() { this.engine?.resume(); this.publish(); }
    newRun() { if (this.stopped)
        return; this.engine?.dispose(); this.engine = new WellnessCoordinator(this.host, openingState(this.host.runId())); this.publish(); }
    stop() { if (this.stopped)
        return; this.stopped = true; this.cleanups.forEach(clean => clean()); this.cleanups = []; this.engine?.dispose(); }
}
export function browserHost(): RuntimeHost {
    const clock = browserClock();
    return { ...clock, runId: () => `FIC-SWS-${crypto.randomUUID().replaceAll('-', '').toUpperCase()}`,
        every: (callback, ms) => { const id = window.setInterval(callback, ms); return () => window.clearInterval(id); },
        listen: (event, callback) => { const target = event === 'visibilitychange' ? document : window; target.addEventListener(event, callback); return () => target.removeEventListener(event, callback); } };
}
