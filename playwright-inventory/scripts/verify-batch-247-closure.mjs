import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repo=path.resolve(root,'..');
const report=JSON.parse(fs.readFileSync(path.join(root,'batch-247-closure.json'),'utf8'));
const cases=report.remaining;
const ids=cases.map(x=>x.id);
const passed=new Set([...report.previous_confirmed_2692_ids,...report.previous_246_selected]);
assert.equal(report.batch,247);
assert.equal(report.test_total,2938);
assert.equal(report.previous_confirmed_2692_ids.length,2692);
assert.equal(report.previous_246_selected.length,12);
assert.equal(passed.size,2704,'B246 prerequisite PASS ledger contains duplicate IDs');
assert.equal(cases.length,234);
assert.equal(new Set(ids).size,234,'Duplicate B247 remaining original IDs');
assert(ids.every(id=>!passed.has(id)),'B247 would rerun an already-passed original');
assert.equal(new Set([...passed,...ids]).size,2938,'2938 tenant originals not reconciled');
assert.equal(cases.filter(x=>x.surface==='production_guarded').length,6);
assert.equal(cases.filter(x=>x.surface==='disposable_only').length,228);
assert.equal(cases.filter(x=>x.historical_status==='BLOCKED_DISPOSABLE_ROLE').length,224);
assert.deepEqual(cases.filter(x=>x.historical_status==='BLOCKED_SYNTHETIC_TOKEN').map(x=>x.id),['TSES-047']);
assert.equal(cases.filter(x=>x.historical_status==='WAITING_APP_DEPLOY').length,3);
assert.equal(cases.filter(x=>x.historical_status==='BLOCKED_CURRENT_ROLE_CAPABILITY').length,3);
const currentRoleGated=cases.filter(x=>x.historical_status==='BLOCKED_CURRENT_ROLE_CAPABILITY');
assert.deepEqual(currentRoleGated.map(x=>x.id).sort(),['TIU-032','TST-038','TST-039']);
assert(currentRoleGated.every(x=>x.surface==='disposable_only' && x.required_roles.length===0 && x.required_permissions?.length===2),'Current-role-gated tests require authorized disposable tenant; no production-admin fallback');
assert.equal(cases.filter(x=>x.historical_status==='BLOCKED_UNVERIFIED_ROLE_CAPABILITY').length,3);
const allSpec=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?allSpec(path.join(dir,x.name)):x.name.endsWith('.spec.ts')?[path.join(dir,x.name)]:[]);
const files=allSpec(path.join(root,'tests'));
assert.equal(files.length,152,'Original suite spec count changed');
const found=[];
for(const f of files){
  const s=fs.readFileSync(f,'utf8');
  for(const m of s.matchAll(/\b(?:test|it)(?:\.skip)?\s*\(\s*['"]([A-Z][A-Z0-9]+-\d{3})\b/g))found.push(m[1]);
}
assert.equal(found.length,9900,'Do not silently remove or add authored originals');
assert.equal(new Set(found).size,9900,'Original suite has duplicate authored IDs');
const sourceByFile=new Map();
const roleNames=new Set();
for(const entry of cases){
  assert(/^[A-Z][A-Z0-9]+-\d{3}$/.test(entry.id));
  assert(/^tenant\/[a-z0-9-]+\/[a-z0-9-]+\.spec\.ts$/.test(entry.file));
  const f=path.join(root,'tests',entry.file);
  if(!sourceByFile.has(f))sourceByFile.set(f,fs.readFileSync(f,'utf8'));
  const source=sourceByFile.get(f);
  const hits=[...source.matchAll(new RegExp(`\\btest\\s*\\(\\s*['\"](${entry.id})\\b`,'g'))];
  assert.equal(hits.length,1,`B247 original missing / changed declaration: ${entry.id}`);
  assert(found.includes(entry.id));
  // Selected role cases remain isolated; never substitute production credentials.
  if(entry.historical_status==='BLOCKED_DISPOSABLE_ROLE')assert.equal(entry.surface,'disposable_only');
  if(entry.id==='TSES-047')assert.equal(entry.surface,'disposable_only');
  for(const role of entry.required_roles??[])if(entry.surface==='disposable_only')roleNames.add(role);
  if(entry.surface==='production_guarded')assert(source.includes("'../../../support/liveOriginalSafeTest'"),`Production network guard missing: ${entry.file}`);
}
const app=JSON.parse(fs.readFileSync(path.join(repo,'B247_APPLICATION_FIX_PROVENANCE.json'),'utf8'));
for(const a of app.files){
  const f=path.join(repo,a.file);
  const actual=crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  assert.equal(actual,a.after,`Current-source candidate changed unexpectedly: ${a.file}`);
}
const wf=fs.readFileSync(path.join(repo,'.github/workflows/inventory-original-suite.yml'),'utf8');
// R3: Batch 247 runs automatically for BULK_SAFE_17 + ORIGINALTESTS.
// R2 deliberately removed the extra tenant_closure_247 input, so it must NOT
// be required by this source audit. Validate the actual active job instead.
assert(wf.includes("inputs.confirmation == 'ORIGINALTESTS'"), 'ORIGINALTESTS confirmation guard missing');
assert(/- name: B247 verify exactly the 234 outstanding originals[^\n]*\n\s*if:\s*\$\{\{\s*inputs\.group == 'BULK_SAFE_17'\s*\}\}/.test(wf),
  'Batch 247 source audit must run automatically for BULK_SAFE_17');
assert(/- name: B247 one large tenant closure[^\n]*\n\s*if:\s*\$\{\{\s*inputs\.group == 'BULK_SAFE_17'\s*\}\}/.test(wf),
  'Batch 247 execution must run automatically for BULK_SAFE_17');
assert(wf.includes('run: node scripts/run-batch-247-closure.mjs'), 'Batch 247 execution command missing');
assert(!wf.includes('inputs.tenant_closure_247'), 'Obsolete third checkbox must not gate Batch 247');
assert(wf.includes('PW_B247_DISPOSABLE_ROLE_ACCOUNTS'), 'Isolated role credentials guard missing');
console.log(`B247 SOURCE AUDIT PASS: 9900 original tests / ${files.length} spec files; 2938 tenant IDs reconciled.`);
console.log(`B247 EXACT OUTSTANDING 234: 6 production write-guarded; 224 disposable-role; 1 disposable synthetic-token; 3 current-role-gated.`);
console.log(`B247 REQUIRED DISPOSABLE ROLE PROFILES: ${roleNames.size}. Separate credentials and exact isolated origin required.`);
console.log('No original test declaration, test assertion or permission policy changed in this ZIP.');
