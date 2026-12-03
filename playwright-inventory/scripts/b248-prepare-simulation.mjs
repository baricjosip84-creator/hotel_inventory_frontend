import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve('');
if(process.env.PW_B248_SIMULATED_ROLES!=='YES' || process.env.PW_BASE_URL!=='http://127.0.0.1:5173'||process.env.VITE_API_BASE_URL!=='http://127.0.0.1:59999')throw new Error('B248 requires localhost frontend and dead localhost API port; no production URL allowed');
const ledger=JSON.parse(fs.readFileSync(path.join(root,'batch-247-closure.json'),'utf8'));
const cases=ledger.remaining.filter(x=>x.surface==='disposable_only');
assert.equal(cases.length,228,'B248 must review exactly the 228 previously blocked original IDs');
assert.equal(new Set(cases.map(x=>x.id)).size,228);
const specs=[...new Set(cases.map(x=>path.join(root,'tests',x.file)))];
assert.equal(specs.length,37,'B248 spec set changed: review before execution');
const write=(relative,before,after)=>{
 const full=path.join(root,relative);const source=fs.readFileSync(full,'utf8');const matches=source.split(before).length-1;
 assert.equal(matches,1,`${relative}: expected exactly one original patch point, found ${matches}`);
 fs.writeFileSync(full,source.replace(before,after));
};
// These are runner-only fixture edits; they are NOT committed to user tests.
// Install the network fence before role/login helpers use a page.
write('support/liveOriginalSafeTest.ts',
 "import { requireDisposableTenantCredentials } from './environment';",
 "import { requireDisposableTenantCredentials } from './environment';\nimport { installSimulatedNetworkFence } from './b248SimulatedSession';");
write('support/liveOriginalSafeTest.ts',
 "  page: async ({ page, bulkSession }, use) => {\n",
 "  page: async ({ page, bulkSession }, use) => {\n    if (process.env.PW_B248_SIMULATED_ROLES === 'YES') {\n      await installSimulatedNetworkFence(page);\n      await use(page);\n      return;\n    }\n");
write('support/tenantSession.ts',
 "import { restoreBulkTenantSession } from './liveOriginalSafeTest';",
 "import { restoreBulkTenantSession } from './liveOriginalSafeTest';\nimport { openSimulatedSession } from './b248SimulatedSession';");
write('support/tenantSession.ts',
 "export async function loginAsTenant(page: Page): Promise<void> {",
 "export async function loginAsTenant(page: Page): Promise<void> {\n  if(process.env.PW_B248_SIMULATED_ROLES==='YES')return openSimulatedSession(page, 'PW_TENANT_DEFAULT');");
write('support/roleSession.ts',
 "import { targetBaseURL } from './environment';",
 "import { targetBaseURL } from './environment';\nimport { openSimulatedSession } from './b248SimulatedSession';");
const rolePath=path.join(root,'support/roleSession.ts');let roleSource=fs.readFileSync(rolePath,'utf8');
const sig=/export async function loginAsDisposableRole\(page: Page, role: ([\s\S]*?)\): Promise<void> \{/;
assert.equal([...roleSource.matchAll(new RegExp(sig.source,'g'))].length,1,'Unknown roleSession signature; fail closed');
roleSource=roleSource.replace(sig,(_,roles)=>`export async function loginAsDisposableRole(page: Page, role: ${roles}): Promise<void> {\n  if(process.env.PW_B248_SIMULATED_ROLES==='YES')return openSimulatedSession(page,role);`);
fs.writeFileSync(rolePath,roleSource);
const baseImports=[];
for(const full of specs){
 const before=fs.readFileSync(full,'utf8');
 if(before.includes("from '../../../support/liveOriginalSafeTest'"))continue;
 const marker="from '@playwright/test';";
 assert(before.includes(marker),`Missing original Playwright import: ${path.relative(root,full)}`);
 const after=before.replace(marker,"from '../../../support/liveOriginalSafeTest';");
 assert.equal(before.replace(marker,''),after.replace("from '../../../support/liveOriginalSafeTest';",''),'Original test body changed');
 fs.writeFileSync(full,after);
 baseImports.push(path.relative(root,full));
}
assert(specs.every(f=>fs.readFileSync(f,'utf8').includes("from '../../../support/liveOriginalSafeTest'")),'Every selected spec must use the same local-only network fence');
const intel='tests/tenant/intelligence-review/intelligence-review.spec.ts';
write(intel,"import { loginAsTenant, fulfillJson } from '../../../support/tenantSession';",
 "import { loginAsTenant, fulfillJson } from '../../../support/tenantSession';\nimport { openSimulatedSession } from '../../../support/b248SimulatedSession';");
const intelFile=path.join(root,intel);let src=fs.readFileSync(intelFile,'utf8');
const roleLoginPattern=/(async function roleLogin\(page:Page,prefix:[^\n]+\)\{)/;
assert(roleLoginPattern.test(src),'Intelligence Review role-login override signature changed');
src=src.replace(roleLoginPattern,`$1\n  if(process.env.PW_B248_SIMULATED_ROLES==='YES')return openSimulatedSession(page,prefix);`);
fs.writeFileSync(intelFile,src);
const allSpec=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?allSpec(path.join(dir,x.name)):x.name.endsWith('.spec.ts')?[path.join(dir,x.name)]:[]);
const files=allSpec(path.join(root,'tests'));
const found=[];
for(const f of files){const s=fs.readFileSync(f,'utf8');for(const m of s.matchAll(/\b(?:test|it)(?:\.skip)?\s*\(\s*['"]([A-Z][A-Z0-9]+-\d{3})\b/g))found.push(m[1]);}
assert.equal(found.length,9900,'9,900 original tests must survive runner-local import adaptation');
assert.equal(new Set(found).size,9900);
assert(cases.every(c=>found.includes(c.id)));
console.log(`B248 SAFETY PREP PASS: all 9900 original assertions intact; ${cases.length} blocked cases selected, ${baseImports.length} unguarded imports adapted ONLY in temporary GitHub checkout.`);
console.log('B248 API DEAD PORT: http://127.0.0.1:59999. No production auth, database, external deployment or network write permitted.');
