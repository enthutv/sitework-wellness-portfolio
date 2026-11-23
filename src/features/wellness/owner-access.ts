/** Browser-local convenience lock. It grants no server authorization. */
export interface OwnerAccount { username: string; salt: string; verifier: string }
export interface OwnerSession { username: string; expires: number }
export const accountKey = 'sitework-wellness-owner-v1';
export const sessionKey = 'sitework-wellness-owner-session-v1';
export const sessionDuration = 30 * 60 * 1000;
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
async function verifier(password: string, salt: string) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', iterations:210000,
        salt:new TextEncoder().encode(salt)}, key, 256);
    return hex(new Uint8Array(bits));
}
export async function createOwner(username: string, password: string): Promise<OwnerAccount> {
    username = username.trim();
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) throw Error('Use 3–40 letters, numbers, dots, dashes or underscores.');
    if (password.length < 12 || password.length > 200) throw Error('Choose a practice password of 12–200 characters.');
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    return {username, salt, verifier:await verifier(password, salt)};
}
export function parseAccount(raw: string | null): OwnerAccount | null {
    if (raw === null) return null;
    const a = JSON.parse(raw) as OwnerAccount;
    if (!a || typeof a.username !== 'string' || typeof a.salt !== 'string' || typeof a.verifier !== 'string' || !/^[a-zA-Z0-9._-]{3,40}$/.test(a.username) || !/^[a-f0-9]{32}$/.test(a.salt) ||
        !/^[a-f0-9]{64}$/.test(a.verifier)) throw Error('The local owner account could not be read.');
    return a;
}
export async function loginOwner(account: OwnerAccount, username: string, password: string, now: number): Promise<OwnerSession> {
    if (password.length > 200 || username.trim() !== account.username || await verifier(password, account.salt) !== account.verifier)
        throw Error('Username or password is incorrect.');
    return {username:account.username, expires:now + sessionDuration};
}
export function currentOwner(raw: string | null, account: OwnerAccount | null, now: number): OwnerSession | null {
    try {
        const s = JSON.parse(raw ?? 'null') as OwnerSession | null;
        return s && account && s.username === account.username && Number.isFinite(s.expires) &&
            s.expires > now && s.expires <= now + sessionDuration ? s : null;
    } catch { return null; }
}
export function logoutOwner(storage: Pick<Storage, 'removeItem'>) { storage.removeItem(sessionKey); }
