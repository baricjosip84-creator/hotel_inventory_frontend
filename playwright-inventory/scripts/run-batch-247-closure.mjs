import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { URL } from 'node:url';
import { startBroker } from './b235-session-broker.mjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ledger=JSON.parse(fs.readFileSync(path.join(root,'batch-247-closure.json'),'utf8'));
const live=ledger.remaining.filter(x=>x.surface==='production_guarded');
const isolated=ledger.remaining.filter(x=>x.surface==='disposable_only');
assert.equal(live.length,9);assert.equal(isolated.length,225);
const origin='https://hotel-inventory-frontend-mauve.vercel.app';
const ordered=(ids)=>[...ids].sort().join(', ');
const summary=[];
function reportPhase(label,ids,resultFile,reason=''){
 const results=new Map();
 if(fs.existsSync(resultFile)){
  const data=JSON.parse(fs.readFileSync(resultFile,'utf8'));
  function walk(s){for(const spec of s.specs??[]){
   const id=spec.title.match(/^([A-Z][A-Z0-9]+-\d{3})\b/)?.[1];
   if(!id)continue;
   if(results.has(id))throw new Error(`Duplicate B247 test result: ${id}`);
   const tests=spec.tests??[];
   const last=tests[0];
   const passed=tests.length===1 && last.expectedStatus==='passed' && last.results?.length===1 && last.results[0].status==='passed';
   const skipped=tests.length===1 && (last.results?.[0]?.status==='skipped' || last.expectedStatus==='skipped');
   results.set(id,passed?'PASS':skipped?'SKIPPED':'FAIL');
  }for(const child of s.suites??[])walk(child);}
  for(const s of data.suites??[])walk(s);
 }
 assert([...results.keys()].every(id=>ids.some(x=>x.id===id)),`${label}: unexpected original was executed`);
 const pass=ids.filter(x=>results.get(x.id)==='PASS').map(x=>x.id);
 const failed=ids.filter(x=>results.get(x.id)==='FAIL').map(x=>x.id);
 const skipped=ids.filter(x=>results.get(x.id)==='SKIPPED').map(x=>x.id);
 const unrun=ids.filter(x=>!results.has(x.id)).map(x=>x.id);
 console.log(`${label}: PASS ${pass.length}/${ids.length}; FAIL ${failed.length}; SKIPPED ${skipped.length}; NOT RUN/BLOCKED ${unrun.length}.`);
 if(pass.length)console.log(`${label} PASS IDs: ${ordered(pass)}`);
 if(failed.length)console.log(`${label} FAIL IDs: ${ordered(failed)}`);
 if(skipped.length)console.log(`${label} SKIPPED IDs: ${ordered(skipped)}`);
 if(unrun.length && unrun.length<=15)console.log(`${label} NOT RUN IDs: ${ordered(unrun)}`);
 if(reason)console.log(`${label} BLOCKER: ${reason}`);
 summary.push({label,expected:ids.length,pass:pass.length,failed:failed.length,skipped:skipped.length,unrun:unrun.length,reason});
 return pass.length;
}
// The private session broker is hosted in this Node process. Never use
// spawnSync while it is serving Playwright workers: doing so blocks the event
// loop and makes every broker exchange fail after its five-second timeout.
function cli(args, env) {
 return new Promise(resolve => {
  const child = spawn(process.execPath, ['node_modules/playwright/cli.js', ...args], {
   cwd: root,
   env: { ...process.env, ...env },
   stdio: 'inherit',
   timeout: 285 * 60 * 1000,
   killSignal: 'SIGTERM',
  });
  let settled = false;
  const finish = code => {
   if (settled) return;
   settled = true;
   resolve(code);
  };
  child.once('error', error => {
   console.error(`B247 browser phase could not start: ${error.message}`);
   finish(1);
  });
  child.once('close', (code, signal) => {
   if (signal) console.error(`B247 browser phase ended from signal ${signal}`);
   finish(signal ? 1 : (code ?? 1));
  });
 });
}
function discover(config,expected,env){
 const run=spawnSync(process.execPath,['node_modules/playwright/cli.js','test',`--config=${config}`,'--list'],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:180_000});
 if(run.status!==0)throw new Error(`Cannot discover reviewed B247 originals in ${config}: ${(run.stderr||'').slice(0,500)}`);
 const total=run.stdout.match(/Total:\s+(\d+)\s+tests?\s+in\s+\d+\s+files?/);
 assert.equal(Number(total?.[1]),expected,`${config}: expected exactly ${expected} original browser tests; no silent omissions`);
 console.log(`B247 Playwright discovery PASS: ${expected} original IDs in ${config}`);
}
// Live run stays inside the existing, proven B246 worker-session and write-blocking adapter.
const liveEnv={PW_BASE_URL:origin,PW_LIVE_ORIGINAL_READONLY:'YES',PW_ORIGINAL_SUITE_GROUP:'BULK_SAFE_17',PW_B247_PHASE:'live',PW_TEST_ENVIRONMENT:'',PLAYWRIGHT_JSON_OUTPUT_FILE:'batch-247-live-results.json'};
assert(process.env.PW_TENANT_EMAIL && process.env.PW_TENANT_PASSWORD,'Existing guarded E2E tenant credentials missing; no tests may be credited');
discover('playwright.b247-live.config.ts',9,{...liveEnv,PW_B247_PHASE:'discovery'});
discover('playwright.b247-disposable.config.ts',225,{PW_B247_PHASE:'discovery'});
const broker=await startBroker(); // Same in-memory session broker proven by the green B246 runner.
liveEnv.PW_B235_SESSION_SOCKET=broker.socketPath;
const liveOutput=path.join(root,'batch-247-live-results.json');
if(fs.existsSync(liveOutput))fs.unlinkSync(liveOutput);
console.log('B247 Phase A: run 9 original tenant cases with no production writes.');
let liveCode;
try {
  liveCode=await cli(['test','--config=playwright.b247-live.config.ts','--workers=1','--timeout=150000','--reporter=list,json'],liveEnv);
} finally { await broker.close(); }
let passed=reportPhase('B247 GUARDED PRODUCTION',live,liveOutput,liveCode===0?'':`Playwright exit ${liveCode}`);
// Role tests must never run with the normal production administrator's credentials.
// Real isolated role accounts (one per permission profile) are mandatory; otherwise no PASS credit.
const disposableOrigin=process.env.PW_B247_DISPOSABLE_ORIGIN?.trim()||'';
const accountsRaw=process.env.PW_B247_DISPOSABLE_ROLE_ACCOUNTS?.trim()||'';
const approved=process.env.PW_B247_DISPOSABLE_APPROVED==='YES_DISPOSABLE';
let roleReason='';
let roleEnv=null;
if(!disposableOrigin||!accountsRaw||!approved){
 roleReason='Isolated origin, separate role-accounts JSON secret and explicit YES_DISPOSABLE approval are required; role cases NOT run on production.';
}else{
 try{
  const url=new URL(disposableOrigin);
  const host=url.hostname.toLowerCase();
  const publicHosts=/(?:^|\.)(?:vercel\.app|onrender\.com|netlify\.app|herokuapp\.com)$/;
  assert(['http:','https:'].includes(url.protocol)&&url.origin===disposableOrigin&&!url.username&&!url.password&&!url.pathname.replaceAll('/','')&&!url.search&&!url.hash,'Isolated origin must be an origin-only URL');
  assert(!publicHosts.test(host),'Public deployment host not eligible for isolated role tests');
  assert(disposableOrigin!==origin,'Production origin forbidden for role tests');
  const parsed=JSON.parse(accountsRaw);
  assert(parsed?.tenant?.email && parsed.tenant.password && parsed.roles && typeof parsed.roles==='object','Incomplete isolated tenant credentials');
  const needed=new Set(isolated.flatMap(x=>x.required_roles||[]));
  const missing=[...needed].filter(r=>!parsed.roles[r]?.email || !parsed.roles[r]?.password);
  assert.equal(missing.length,0,`Missing ${missing.length} distinct disposable role account profiles: ${missing.slice(0,25).join(', ')}`);
  roleEnv={PW_BASE_URL:disposableOrigin,PW_DISPOSABLE_ORIGIN:disposableOrigin,PW_B247_DISPOSABLE_ORIGIN:disposableOrigin,PW_TEST_ENVIRONMENT:'disposable',PW_LIVE_ORIGINAL_READONLY:'NO',PW_ORIGINAL_SUITE_GROUP:'',PW_TENANT_EMAIL:parsed.tenant.email,PW_TENANT_PASSWORD:parsed.tenant.password,PLAYWRIGHT_JSON_OUTPUT_FILE:'batch-247-role-results.json'};
  for(const [role,creds] of Object.entries(parsed.roles)){
   assert(/^PW_[A-Z0-9_]+$/.test(role),'Role name not allowed');
   assert(typeof creds.email==='string' && typeof creds.password==='string','Invalid disposable role credential');
   roleEnv[`${role}_EMAIL`]=creds.email;roleEnv[`${role}_PASSWORD`]=creds.password;
  }
 }catch(err){roleReason=`Disposable preflight rejected the environment: ${err.message}`;}
}
const roleOutput=path.join(root,'batch-247-role-results.json');
if(fs.existsSync(roleOutput))fs.unlinkSync(roleOutput);
if(roleEnv){
 console.log(`B247 Phase B: run ${isolated.length} original role/synthetic-token cases on approved ISOLATED origin only.`);
 const code=await cli(['test','--config=playwright.b247-disposable.config.ts','--workers=3','--timeout=150000','--reporter=list,json'],roleEnv);
 passed+=reportPhase('B247 ISOLATED TENANT',isolated,roleOutput,code===0?'':`Playwright exit ${code}`);
}else{
 console.log('B247 Phase B: no genuine disposable role credentials/environment; safe hold, NOT an application PASS.');
 passed+=reportPhase('B247 ISOLATED TENANT',isolated,roleOutput,roleReason);
}
const current=2704+passed,notPassed=2938-current;
console.log(`B247 ORIGINAL TENANT CLOSURE: ${current}/2938 PASS (${(100*current/2938).toFixed(2)}%), ${notPassed} NOT YET PASS.\nB247 NEW PASSES: ${passed}/234.`);
console.log('Earlier 2704 baseline assumes the user-reported green R6 run was 12/12; only B247 new results are machine-verified here.');
const md=['## Batch 247 — tenant closure','',`- Previously green (user-reported R6): 2704/2938`,`- B247 newly verified: ${passed}/234`,`- Tenant total conditional on R6: ${current}/2938 (${(100*current/2938).toFixed(2)}%)`,`- Outstanding: ${notPassed}`,'',...summary.map(s=>`- ${s.label}: ${s.pass}/${s.expected} PASS; ${s.failed} FAIL; ${s.skipped} SKIP; ${s.unrun} NOT RUN. ${s.reason}`)];
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md.join('\n')+'\n');
if(notPassed){console.error('B247 closure remains RED by design: unresolved originals never count as PASS.');process.exitCode=1;}
else console.log('B247 TENANT CLOSURE GREEN — all 2938/2938 original tenant tests actually passed.');
