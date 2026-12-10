// A correlation hint only, not a credential or a local conversation cache.
// Keys are scoped to a SHA-256 digest of tenant/user/session, never raw IDs.
const PREFIX = 'inventory_stock_agent_recovery_v1:';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SCOPE = /^[0-9a-f]{64}$/;
const TTL = 24 * 60 * 60 * 1000;
export type RecoveryPointer = { id: string; state: 'pending' | 'saved'; at: number };

export async function recoveryScope(identity: string): Promise<string> {
  if (!identity || !globalThis.crypto?.subtle) throw new Error('Secure recovery unavailable');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
function prefix(scope: string) {
  if (!SCOPE.test(scope)) throw new Error('Invalid recovery scope');
  return PREFIX + scope + ':';
}
function key(scope: string, id: string) {
  if (!UUID.test(id)) throw new Error('Invalid recovery request');
  return prefix(scope) + id;
}
function keys(storage: Storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => k !== null);
}
export function readRecoveryPointers(scope: string, storage: Storage = localStorage, now = Date.now()): RecoveryPointer[] {
  const start = prefix(scope);
  const result: RecoveryPointer[] = [];
  for (const k of keys(storage)) {
    if (!k.startsWith(start)) continue;
    const id = k.slice(start.length);
    const raw = storage.getItem(k);
    const match = raw?.match(/^([ps]):(\d{1,16})$/);
    const at = Number(match?.[2]);
    if (!UUID.test(id) || !match || !Number.isSafeInteger(at) || at > now || now - at >= TTL) {
      storage.removeItem(k); continue;
    }
    result.push({ id, state: match[1] === 'p' ? 'pending' : 'saved', at });
  }
  return result.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
export function rememberPending(scope: string, id: string, storage: Storage = localStorage, now = Date.now()): void {
  // Each request has its own entry: concurrent tabs cannot overwrite a
  // different request. Refuse another send if an unresolved entry is known.
  if (readRecoveryPointers(scope, storage, now).some(p => p.state === 'pending')) throw new Error('Pending recovery exists');
  const k = key(scope, id);
  const value = `p:${now}`;
  storage.setItem(k, value);
  if (storage.getItem(k) !== value) throw new Error('Recovery storage unavailable');
}
export function forgetRecovery(scope: string, id: string, storage: Storage = localStorage): void {
  storage.removeItem(key(scope, id));
}
export function forgetSavedRecovery(scope: string, storage: Storage = localStorage): void {
  for (const p of readRecoveryPointers(scope, storage)) if (p.state === 'saved') forgetRecovery(scope, p.id, storage);
}
export function markRecoverySaved(scope: string, id: string, storage: Storage = localStorage, now = Date.now()): void {
  const k = key(scope, id);
  // Do not resurrect a pointer discarded by another tab or authentication cleanup.
  const original = readRecoveryPointers(scope, storage, now).find(p => p.id === id);
  if (!original) return;
  storage.setItem(k, `s:${original.at}`);
  for (const p of readRecoveryPointers(scope, storage, now)) {
    if (p.state === 'saved' && p.id !== id) forgetRecovery(scope, p.id, storage);
  }
}
export function clearStockAgentRecovery(): void {
  // Auth and permission cleanup must never break login/logout if storage fails.
  try { for (const k of keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); } catch { /* fail closed on next access */ }
}
