/** Wall observations label work; monotonic eligible time alone advances it. */
export interface ClockSample {
    wall: number;
    mono: number;
    visible: boolean;
}
export interface Clock {
    read(): ClockSample;
}
export type PauseReason = 'hidden' | 'manual' | 'throttled' | 'clock_change' | 'disposed';
export class ActiveClock {
    private last: ClockSample;
    reason?: PauseReason;
    active = 0;
    constructor(privateClock: Clock) {
        this.source = privateClock;
        this.last = privateClock.read();
        if (!this.last.visible)
            this.reason = 'hidden';
    }
    private source: Clock;
    read() { return this.source.read(); }
    observe() {
        const now = this.read(), previous = this.last;
        this.last = now;
        if (this.reason === 'disposed')
            return { now, delta: 0, previous };
        if (!now.visible) {
            this.reason = this.reason && this.reason !== 'hidden' ? this.reason : 'hidden';
            return { now, delta: 0, previous };
        }
        if (this.reason === 'hidden') {
            this.reason = undefined;
            return { now, delta: 0, previous };
        }
        if (this.reason)
            return { now, delta: 0, previous };
        const delta = now.mono - previous.mono;
        if (!Number.isFinite(delta) || !Number.isFinite(now.wall) || delta < 0 || Math.abs((now.wall - previous.wall) - delta) > 5000) {
            this.reason = 'clock_change';
            return { now, delta: 0, previous };
        }
        if (delta > 1000) {
            this.reason = 'throttled';
            return { now, delta: 0, previous };
        }
        this.active += delta;
        return { now, delta, previous };
    }
    pause() {
        if (this.reason !== 'disposed')
            this.reason = 'manual';
        this.last = this.read();
    }
    resume() {
        if (this.reason === 'disposed')
            return;
        this.last = this.read();
        this.reason = this.last.visible ? undefined : 'hidden';
    }
    dispose() { this.reason = 'disposed'; }
}
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export function manila(wall: number) {
    const parts = Object.fromEntries(formatter.formatToParts(wall).map(p => [p.type, p.value]));
    const hour = Number(parts.hour), minute = Number(parts.minute), second = Number(parts.second);
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour, minute, second, focus: hour < 6 ? 'reconciliation' : hour < 12 ? 'inquiries' : hour < 18 ? 'handover' : 'reporting' } as const;
}
/** Opt-in adapters only; importing this module starts no timer or listener. */
export function browserClock(): Clock { return { read: () => ({ wall: Date.now(), mono: performance.now(), visible: document.visibilityState === 'visible' }) }; }
export function bindVisibility(target: Pick<Document, 'addEventListener' | 'removeEventListener'>, observe: () => void) {
    const listener = () => observe();
    target.addEventListener('visibilitychange', listener);
    return () => target.removeEventListener('visibilitychange', listener);
}
