// Actual component handlers are tested in check-stock-agent-recovery-component.cjs.
// This complements them with AST/source wiring checks; not a browser/build test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const layout = fs.readFileSync('src/layouts/AppLayout.tsx','utf8');
const router = fs.readFileSync('src/app/router.tsx','utf8');
const agent = fs.readFileSync('src/components/agent/TenantStockAgent.tsx','utf8');
let n=0;
function test(name, fn){fn();n++;console.log('PASS '+name);}
test('dashboard action requires normal tenant administrator; support sessions excluded',()=>{
  assert.match(layout,/const hasTenantUserAttentionActor = tenantAccess\.hasTenantContext\s*&& Boolean\(tenantAccess\.userId\)\s*&& !supportSession\.isSupportSession;/);
  assert.match(layout,/const canOpenPilotSetup = location\.pathname === '\/dashboard' && role === 'admin' && hasTenantUserAttentionActor;/);
});
test('explicit click changes local state only; no navigation',()=>{
  assert.match(layout,/const \[pilotSetupOpen, setPilotSetupOpen\] = useState\(false\)/);
  assert.match(layout,/\{canOpenPilotSetup \? \(\s*<button type="button" style=\{styles\.agentPilotSetupButton\} aria-expanded=\{pilotSetupOpen\}\s*onClick=\{\(\) => setPilotSetupOpen\(true\)\}>/);
});
test('route, user, tenant, role and support transitions clear local intent',()=>{
  assert.match(layout,/useEffect\(\(\) => \{\s*setPilotSetupOpen\(false\);\s*\}, \[location\.pathname, role, tenantAccess\.tenantId, tenantAccess\.userId, supportSession\.isSupportSession\]\);/);
});
test('only one agent mounted inside protected tenant shell with explicit local state and close',()=>{
  assert.match(router,/path: '\/',\s*element: \(\s*<ProtectedRoute>\s*<AppLayout \/>\s*<\/ProtectedRoute>/);
  assert.equal((layout.match(/<TenantStockAgent\b/g)||[]).length,1);
  assert.equal((router.match(/<TenantStockAgent\b/g)||[]).length,0);
  assert.match(layout,/<TenantStockAgent pilotSetupRequested=\{canOpenPilotSetup && pilotSetupOpen\}\s*onClosePilotSetup=\{\(\) => setPilotSetupOpen\(false\)\} \/>/);
});
test('no weakening of actor guard or backend account selector check',()=>{
  assert.match(agent,/if \(!identity\?\.tenantId \|\| !identity\.userId \|\| identity\.supportSession \|\| !session \|\| !hasPermission\(TENANT_PERMISSIONS\.STOCK_READ\)\) return '';/);
  assert.match(agent,/if \(pilotSetupRequested \|\| new URLSearchParams\(search\)\.get\('agentPilotSetup'\) === '1'\)/);
  assert.match(agent,/if \(!active \|\| actorKey\(\) !== identity\) return;/);
  assert.match(agent,/parts\.some\(\(p,i\) => p\.toLowerCase\(\) !== current\[i\]\?\.toLowerCase\(\)\)/);
});
for(const p of ['src/layouts/AppLayout.tsx','src/app/router.tsx','src/components/agent/TenantStockAgent.tsx'])test('TSX transpile '+p,()=>{const r=ts.transpileModule(fs.readFileSync(p,'utf8'),{fileName:p,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.deepEqual(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[]);});
console.log(`${n}/${n} dashboard entry wiring/transpile checks PASS (not browser tests)`);
