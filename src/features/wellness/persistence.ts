import { limits, type WellnessCheckpoint } from './coordinator.ts';
import { scope } from './domain.ts';
import { knowledgeLimits } from './knowledge.ts';

export const databaseName = 'sitework-wellness-store';
const storeName = 'session';
const schema = 1;

export interface SavedSession {
    schema: typeof schema;
    revision: number;
    payload: string;
    digest: string;
}

const object = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);
const counter = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const bounded = (value: unknown, max: number): value is unknown[] =>
    Array.isArray(value) && value.length <= max;
const numbers = (value: Record<string, unknown>, keys: string[]) =>
    keys.every(key => counter(value[key]));
const timed = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function validateCheckpoint(value: unknown): asserts value is WellnessCheckpoint {
    const bad = () => { throw new Error('invalid_session'); };
    if (!object(value)) return bad();
    const {domain, knowledge, tasks, reviews, due, events, totals, active, nextSlot} = value;
    if (!object(domain) || !object(knowledge) || !object(knowledge.state) || !object(totals)) return bad();
    const k = knowledge.state;
    if (typeof domain.run !== 'string' || !/^FIC-SWS-[A-Z0-9]+$/.test(domain.run) ||
        domain.scope !== scope ||
        k.run !== domain.run || !counter(domain.sequence) ||
        !bounded(domain.catalog, 300) || !bounded(domain.lots, 300) ||
        !bounded(domain.inquiries, 300) || !bounded(domain.orders, limits.orders) ||
        !bounded(domain.references, 10000) || !object(domain.receipts) ||
        !counter(domain.compactedReceipts ?? 0) ||
        Object.keys(domain.receipts).length + ((domain.compactedReceipts ?? 0) as number) !== domain.sequence ||
        Object.keys(domain.receipts).length > 2000 ||
        !bounded(tasks, limits.openTasks + limits.terminalTasks) ||
        !bounded(reviews, limits.openReviews + limits.terminalReviews) ||
        !bounded(due, limits.due) || !bounded(events, limits.events) ||
        !bounded(k.proposals, knowledgeLimits.proposals) || !bounded(k.uses, knowledgeLimits.uses) ||
        !bounded(k.history, knowledgeLimits.history) || !bounded(knowledge.receipts, knowledgeLimits.commands) ||
        !numbers(knowledge, ['sequence','eventCursor']) || !numbers(k, ['totalUses','totalSearches']) ||
        !numbers(value, ['sequence','scenarioSequence','eventSequence']) ||
        !numbers(totals, ['tasks','requests','approved','rejected','completed','skippedSlots']) ||
        !timed(active) || !counter(nextSlot) || nextSlot <= active || typeof value.generation !== 'boolean') return bad();
    if (k.priorRuns !== undefined && (!bounded(k.priorRuns,knowledgeLimits.proposals) ||
        !k.priorRuns.every(run=>typeof run==='string' && /^FIC-SWS-[A-Z0-9]+$/.test(run)))) return bad();
    if (domain.cycleCommands !== undefined && domain.cycleCommands !== true) return bad();
    if (value.businessResetAt !== undefined && !counter(value.businessResetAt)) return bad();
    const cycle = value.cycle;
    if (cycle !== undefined && (!object(cycle) || !counter(cycle.number) || cycle.number < 1 ||
        !['active','finishing','waiting_review','waiting_work','closing'].includes(String(cycle.phase)) ||
        (cycle.phase === 'active' ? cycle.reason !== undefined : !['completed_target','capacity'].includes(String(cycle.reason))) ||
        (cycle.number > 1 && domain.cycleCommands !== true))) return bad();
    if (domain.cycleCommands && (!object(cycle) || (cycle.number as number) < 2)) return bad();
    if (value.nextOwnerRequest !== undefined && !timed(value.nextOwnerRequest)) return bad();
    if (value.ownerRequests !== undefined) {
        if (!bounded(value.ownerRequests, 300)) return bad();
        const ids = new Set<string>();
        for (const request of value.ownerRequests) {
            if (!object(request) || typeof request.id !== 'string' || typeof request.run !== 'string' ||
                !/^FIC-SWS-[A-Z0-9]+$/.test(request.run) || typeof request.task !== 'string' ||
                !request.task.startsWith(request.run + '-TASK-') || request.id !== request.task + '-REVIEW' ||
                ids.has(request.id) || !counter(request.created) || !['Pending','Approved','Rejected'].includes(String(request.status)) ||
                (request.version !== undefined && !counter(request.version)) ||
                (request.status !== 'Pending' && (!counter(request.decided) || !['Owner','Workflow'].includes(String(request.source)))) ||
                (request.rejectionReason !== undefined && (request.status !== 'Rejected' || request.source !== 'Owner' || typeof request.rejectionReason !== 'string' || !request.rejectionReason.trim() || request.rejectionReason.length > 500)) ||
                (request.source === 'Owner' && (typeof request.reviewer !== 'string' || !request.reviewer.trim() || request.reviewer.length > 80)) ||
                (request.source === 'Workflow' && (request.status !== 'Approved' || !['supplierReview','reportReview','customerReview'].includes(String(request.step)))) ||
                (request.status === 'Pending' && (request.run !== domain.run || !tasks.some(t => object(t) && t.id === request.task && object(t.scenario) && t.scenario.kind === request.kind && Array.isArray(t.stages) && object(t.stages[t.stage as number]) && (t.stages[t.stage as number] as Record<string,unknown>).step === request.step && (t.stages[t.stage as number] as Record<string,unknown>).owner === request.employee)))) return bad();
            ids.add(request.id);
        }
    }
    const run = domain.run;
    if (!tasks.every(t => object(t) && typeof t.id === 'string' && counter(t.sequence) &&
        t.id === `${run}-TASK-${t.sequence}` && t.sequence <= (value.sequence as number) &&
        Array.isArray(t.stages) && counter(t.stage) && t.stage <= t.stages.length &&
        reviews.some(r => object(r) && r.id === t.review && r.task === t.id)) ||
        new Set(tasks.map(t => (t as {id:string}).id)).size !== tasks.length ||
        !events.every((e,i) => object(e) && e.sequence === (value.eventSequence as number) - events.length + i + 1) ||
        !knowledge.receipts.every(entry => Array.isArray(entry) && entry.length === 2 && entry.every(v => typeof v === 'string'))) return bad();
}

async function digest(revision: number, payload: string) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([schema, revision, payload])));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
}
export async function encodeSession(revision: number, state: WellnessCheckpoint): Promise<SavedSession> {
    const payload = JSON.stringify(state);
    return {schema, revision, payload, digest: await digest(revision, payload)};
}
export async function decodeSession(record: unknown) {
    if (!object(record) || record.schema !== schema || !counter(record.revision) || record.revision === 0 ||
        typeof record.payload !== 'string' || record.payload.length > 16_000_000 ||
        record.digest !== await digest(record.revision, record.payload)) throw new Error('invalid_session');
    const state: unknown = JSON.parse(record.payload);
    validateCheckpoint(state);
    return {revision: record.revision, state};
}

export interface SessionStore {
    read(): Promise<unknown>;
    commit(expected: number, state: WellnessCheckpoint): Promise<number | null>;
    close(): void;
}
export function openSessionStore(factory: IDBFactory = indexedDB): Promise<SessionStore> {
    return new Promise((resolve,reject) => {
        const request = factory.open(databaseName, 1);
        let blocked = false;
        request.onupgradeneeded = () => request.result.createObjectStore(storeName);
        request.onblocked = () => { blocked = true; reject(new Error('storage_blocked')); };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            if (blocked) { db.close(); return; }
            db.onversionchange = () => db.close();
            resolve({
                close: () => db.close(),
                read: () => new Promise((done,fail) => {
                    const tx = db.transaction(storeName,'readonly');
                    const read = tx.objectStore(storeName).get('current');
                    tx.oncomplete = () => done(read.result);
                    tx.onabort = () => fail(tx.error);
                }),
                async commit(expected,state) {
                    const record = await encodeSession(expected + 1,state);
                    return new Promise((done,fail) => {
                        const tx = db.transaction(storeName,'readwrite',{durability:'strict'});
                        const store = tx.objectStore(storeName);
                        const read = store.get('current');
                        let written = false;
                        read.onsuccess = () => {
                            const current = read.result;
                            if (expected === 0 ? current !== undefined :
                                current?.schema !== schema || current?.revision !== expected) return;
                            store.put(record,'current');
                            written = true;
                        };
                        tx.oncomplete = () => done(written ? record.revision : null);
                        tx.onabort = () => fail(tx.error);
                    });
                },
            });
        };
    });
}
