// Actual production helper/auth code, with storage and monitoring doubles.
// This is an executable lifecycle test, not a React/browser or real HTTP test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { webcrypto, randomUUID } = require('node:crypto');
const root = path.join(__dirname, '../src');
class StorageFixture {
  map = new Map();
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.get(k) ?? null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
const storage = new StorageFixture();
const env = { localStorage: storage, crypto: webcrypto, TextEncoder, atob, console, CustomEvent: class {}, window: { dispatchEvent() {} } };
function compile(file, dependencies = {}, suffix = '') {
  const result = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8') + suffix, {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true
  });
  assert.deepEqual((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error), []);
  const mod = { exports: {} };
  vm.runInNewContext(result.outputText, { ...env, exports: mod.exports, require(name) { assert.ok(Object.hasOwn(dependencies, name), name); return dependencies[name]; } });
  return mod.exports;
}
const H = compile('lib/stockAgentRecovery.ts');
const A = compile('lib/auth.ts', { './stockAgentRecovery': H, '../observability/runtimeErrorMonitoring': { clearRuntimeIdentity() {}, setRuntimeIdentity() {} } });
const P = compile('lib/permissions.ts', { './auth': A, './stockAgentRecovery': H });
const token = (user, tenant, sid, extra = {}) => `fixture.${Buffer.from(JSON.stringify({ id: user, tenant_id: tenant, sid, role: 'staff', ...extra })).toString('base64url')}.fixture`;
const sameToken = token('user-a', 'tenant-a', 'session-a');
const id = randomUUID(), id2 = randomUUID(), id3 = randomUUID();
const t = Date.now();
let count = 0;
async function test(name, fn) { await fn(); console.log('PASS '+name); count++; }
(async () => {
  const scope = await H.recoveryScope('tenant-a:user-a:session-a');
  const otherSession = await H.recoveryScope('tenant-a:user-a:session-b');
  const otherUser = await H.recoveryScope('tenant-a:user-b:session-a');
  const otherTenant = await H.recoveryScope('tenant-b:user-a:session-a');
  await test('opaque scope bound to tenant, user and session', () => {
    assert.match(scope, /^[0-9a-f]{64}$/); assert.equal(new Set([scope, otherSession, otherUser, otherTenant]).size, 4);
  });
  await test('request stored before POST; storage contains only hash, UUID and bounded metadata', () => {
    H.rememberPending(scope,id,storage,t);
    const entries = [...storage.map]; assert.equal(entries.length,1);
    assert.ok(entries[0][0].endsWith(`:${scope}:${id}`)); assert.equal(entries[0][1],`p:${t}`);
    assert.ok(!JSON.stringify(entries).includes('tenant-a:user-a:session-a'));
  });
  await test('new module instance recovers exact request after simulated reload', () => {
    const fresh = compile('lib/stockAgentRecovery.ts'); assert.equal(fresh.readRecoveryPointers(scope,storage,t)[0].id,id);
  });
  await test('other session/user/tenant cannot discover pointer', () => {
    for (const x of [otherSession,otherUser,otherTenant]) assert.equal(H.readRecoveryPointers(x,storage,t).length,0);
  });
  await test('unresolved request blocks new send', () => {
    assert.throws(() => H.rememberPending(scope,id2,storage,t), /Pending recovery exists/);
    assert.equal(H.readRecoveryPointers(scope,storage,t).length,1);
  });
  await test('successful response preserves exact last request, permits next explicit send', () => {
    H.markRecoverySaved(scope,id,storage,t+1);
    const saved=H.readRecoveryPointers(scope,storage,t+2)[0]; assert.equal(saved.state,'saved'); assert.equal(saved.at,t);
    H.rememberPending(scope,id2,storage,t+2); assert.equal(H.readRecoveryPointers(scope,storage,t+2).length,2);
  });
  await test('concurrent-tab distinct request entries survive; settling one never removes another pending', () => {
    // Inject the narrow interleaving in which both tabs passed the check.
    storage.setItem(`inventory_stock_agent_recovery_v1:${scope}:${id3}`,`p:${t+3}`);
    H.markRecoverySaved(scope,id2,storage,t+3);
    const p=H.readRecoveryPointers(scope,storage,t+3); assert.equal(p.length,2);
    assert.equal(p.find(x=>x.state==='pending').id,id3); assert.equal(p.find(x=>x.state==='saved').id,id2);
  });
  await test('local discard never recreates pointer after late response; other saved hint unchanged', () => {
    H.forgetRecovery(scope,id3,storage); H.markRecoverySaved(scope,id3,storage,t+4);
    assert.equal(H.readRecoveryPointers(scope,storage,t+4).length,1);
  });
  await test('malformed, future and expired entries rejected; unrelated storage preserved', () => {
    storage.setItem('unrelated','keep');
    storage.setItem(`inventory_stock_agent_recovery_v1:${scope}:bad`,'p:123');
    storage.setItem(`inventory_stock_agent_recovery_v1:${scope}:${id3}`,`p:${t+90000000}`);
    assert.equal(H.readRecoveryPointers(scope,storage,t+86400003).length,0); assert.equal(storage.getItem('unrelated'),'keep');
  });
  await test('storage write denial or silent failure blocks submission', () => {
    const denied=new StorageFixture(); denied.setItem=()=>{throw new Error('denied');}; assert.throws(()=>H.rememberPending(scope,id,denied,t),/denied/);
    const silent=new StorageFixture(); silent.setItem=()=>{}; assert.throws(()=>H.rememberPending(scope,id,silent,t),/unavailable/);
  });
  await test('manual selection removes saved hint only, not pending request', () => {
    H.rememberPending(scope,id,storage,t); H.markRecoverySaved(scope,id,storage,t); H.rememberPending(scope,id2,storage,t);
    H.forgetSavedRecovery(scope,storage); assert.equal(H.readRecoveryPointers(scope,storage,t)[0].id,id2);
    H.forgetRecovery(scope,id2,storage);
  });
  await test('same-session access token rotation preserves recovery', () => {
    A.saveAuthTokens({accessToken:sameToken}); H.rememberPending(scope,id,storage);
    A.saveAuthTokens({accessToken:token('user-a','tenant-a','session-a',{exp:9999999999})}); assert.equal(H.readRecoveryPointers(scope,storage).length,1);
  });
  await test('different session clears recovery but not unrelated application storage', () => {
    A.saveAuthTokens({accessToken:token('user-a','tenant-a','session-b')}); assert.equal(H.readRecoveryPointers(scope,storage).length,0); assert.equal(storage.getItem('unrelated'),'keep');
  });
  await test('different account and tenant clear recovery', () => {
    H.rememberPending(otherSession,id,storage); A.saveAuthTokens({accessToken:token('user-b','tenant-a','session-b')}); assert.equal(H.readRecoveryPointers(otherSession,storage).length,0);
    H.rememberPending(otherUser,id,storage); A.saveAuthTokens({accessToken:token('user-b','tenant-b','session-b')}); assert.equal(H.readRecoveryPointers(otherUser,storage).length,0);
  });
  await test('logout and support-session entry/exit clear recovery', () => {
    A.saveAuthTokens({accessToken:sameToken}); H.rememberPending(scope,id,storage); A.clearAuthTokens(); assert.equal(H.readRecoveryPointers(scope,storage).length,0);
    A.saveAuthTokens({accessToken:sameToken}); H.rememberPending(scope,id,storage); A.saveSupportSessionAccessToken(token('user-a','tenant-a','session-a',{typ:'support_session'})); assert.equal(H.readRecoveryPointers(scope,storage).length,0);
    H.rememberPending(scope,id,storage); A.clearSupportSessionAccessToken(); assert.equal(H.readRecoveryPointers(scope,storage).length,0);
  });
  await test('authoritative stock permission revocation clears correlation; transient missing snapshot does not', () => {
    A.saveAuthTokens({accessToken:sameToken}); H.rememberPending(scope,id,storage);
    P.clearTenantPermissionSnapshot(); assert.equal(H.readRecoveryPointers(scope,storage).length,1);
    P.setTenantPermissionSnapshot({tenant_id:'tenant-a',user_id:'user-a',role:'staff',permissions:[P.TENANT_PERMISSIONS.STOCK_READ]}); assert.equal(H.readRecoveryPointers(scope,storage).length,1);
    P.setTenantPermissionSnapshot({tenant_id:'tenant-a',user_id:'user-a',role:'staff',permissions:[]}); assert.equal(H.readRecoveryPointers(scope,storage).length,0);
  });
  console.log(`${count}/${count} actual helper/auth lifecycle checks PASS`);
})().catch(err=>{console.error(err);process.exitCode=1;});
