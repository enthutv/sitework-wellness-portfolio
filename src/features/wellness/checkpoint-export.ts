import {databaseName, decodeSession, type SavedSession} from './persistence.ts';
import {execute} from './domain.ts';

const forbidden = /^(?:password|passwordHash|passwordVerifier|verifier|salt|token|accessToken|refreshToken|sessionToken|credentials|authorization|cookie|ownerAccount|ownerSession|auth)$/i;
function checkSecrets(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
        if (forbidden.test(key)) throw Error('checkpoint_export_invalid');
        checkSecrets(child);
    }
}
/** Validates the exact committed envelope; never repairs, strips or re-encodes its payload. */
export async function validateBusinessExport(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Object.keys(raw).sort().join(',') !== 'digest,payload,revision,schema')
        throw Error('checkpoint_export_invalid');
    const record = raw as SavedSession;
    const decoded = await decodeSession(record);
    checkSecrets(decoded.state);
    const d = decoded.state.domain;
    if (new Set(d.orders.map(o=>o.id)).size !== d.orders.length || new Set(d.references).size !== d.references.length ||
        !d.lots.every(l=>Number.isSafeInteger(l.onHand)&&Number.isSafeInteger(l.reserved)&&Number.isSafeInteger(l.quarantined)&&l.onHand>=0&&l.reserved>=0&&l.quarantined>=0&&l.reserved+l.quarantined<=l.onHand))
        throw Error('checkpoint_export_invalid');
    for (const receipt of Object.values(d.receipts)) {
        const replay = execute(d, JSON.parse(receipt.fingerprint));
        if (!replay.replayed || replay.state !== d) throw Error('checkpoint_export_invalid');
    }
    return {record, state:decoded.state, filename:`sitework-checkpoint-${d.run}-revision-${record.revision}.json`,
        json:JSON.stringify(record,null,2)};
}
/** Only reads an existing store. Missing databases are aborted before upgrade creation. */
export async function exportBusinessCheckpoint(factory: IDBFactory = indexedDB) {
    const raw = await new Promise<unknown>((resolve,reject)=>{
        const request = factory.open(databaseName);
        request.onupgradeneeded = ()=>{request.transaction?.abort();reject(Error('checkpoint_export_missing'));};
        request.onerror = ()=>reject(Error('checkpoint_export_unavailable'));
        request.onblocked = ()=>reject(Error('checkpoint_export_unavailable'));
        request.onsuccess = ()=>{
            const db = request.result;
            db.onversionchange = ()=>db.close();
            try {
                if (!db.objectStoreNames.contains('session')) throw Error('checkpoint_export_missing');
                const tx = db.transaction('session','readonly');
                const read = tx.objectStore('session').get('current');
                tx.oncomplete = ()=>{db.close();resolve(read.result);};
                tx.onabort = ()=>{db.close();reject(Error('checkpoint_export_unavailable'));};
            } catch {db.close();reject(Error('checkpoint_export_unavailable'));}
        };
    });
    if (!raw) throw Error('checkpoint_export_missing');
    return validateBusinessExport(raw);
}
