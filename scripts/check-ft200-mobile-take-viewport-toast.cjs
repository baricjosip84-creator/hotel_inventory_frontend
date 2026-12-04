'use strict';
// FT200: exercise the real MobileExecutionPage runAction branch after transpilation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'src/pages/MobileExecutionPage.tsx'), 'utf8');
const feedback = fs.readFileSync(path.join(root, 'src/lib/actionFeedback.ts'), 'utf8');
const sourceFile = ts.createSourceFile('MobileExecutionPage.tsx', page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
assert.equal(sourceFile.parseDiagnostics.length, 0, 'Mobile Execution source must parse');
let fn = null;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(sourceFile) === 'runAction') fn = node;
  ts.forEachChild(node, visit);
}
visit(sourceFile);
assert.ok(fn && fn.initializer && ts.isArrowFunction(fn.initializer), 'Mobile runAction handler required');
const code = ts.transpileModule(`const runAction = ${fn.initializer.getText(sourceFile)};`, {compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.None}}).outputText;
assert.ok(page.includes("import { showTenantActionSuccess } from '../lib/actionFeedback';"));
assert.ok(feedback.includes("export function showTenantActionSuccess(message: string)"));
assert.match(page, /skipMutationFeedback: true \/\/ Page displays/);
assert.ok(!page.includes("setMessage(action === 'take'"), 'No subtle inline Take Task success path');
assert.match(page, /if \(first\?\.status !== 'applied'\) throw new Error/);
let assertions = 6;
function makeHarness({online=true,result={results:[{operation_id:'op-test',task_id:'task-1',action:'take',status:'applied'}]},throwError=null}={}) {
  const calls={toast:[],messages:[],errors:[],requests:[],refetch:0,offline:0};
  const context={
    navigator:{onLine:online}, console, Date,
    makeId:()=>'op-test',getDeviceId:()=>'device-test',ui:(text)=>text,
    canRunAction:()=>true,pending:[],syncing:false,
    persistPending:()=>{calls.offline+=1;return true;},
    setMessage:(m)=>calls.messages.push(m),
    setEvidenceMessage:()=>{},setActionError:(e)=>calls.errors.push(e),
    setBusyTaskId:()=>{},setBlockReasonTaskId:()=>{},setBlockReason:()=>{},
    showTenantActionSuccess:(s)=>calls.toast.push(s),
    mobileExecutionQuery:{refetch:async()=>{calls.refetch+=1;}},
    apiRequest:async(path,options)=>{calls.requests.push({path,options});if(throwError)throw throwError;return result;},
    ApiError:class ApiError extends Error {},
    JSON
  };
  vm.runInNewContext(code+'\nthis.runAction = runAction;',context);
  return {calls,run:()=>context.runAction({id:'task-1',title:'Test task'},'take')};
}
(async()=>{
  let h=makeHarness(); await h.run();
  assert.deepEqual(h.calls.toast,['Task assigned to you.']); assertions++;
  assert.ok(!h.calls.messages.some(Boolean)); assertions++;
  assert.equal(h.calls.requests.length,1); assertions++;
  assert.equal(h.calls.requests[0].options.skipMutationFeedback,true); assertions++;
  assert.equal(h.calls.refetch,1); assertions++;
  assert.equal(h.calls.requests[0].path,'/inventory-capabilities/mobile-sync'); assertions++;

  h=makeHarness({result:{results:[{operation_id:'op-test',task_id:'task-1',action:'take',status:'failed',error:'Not allowed'}]}}); await h.run();
  assert.deepEqual(h.calls.toast,[]); assertions++;
  assert.ok(h.calls.errors.includes('Not allowed')); assertions++;
  assert.equal(h.calls.refetch,0); assertions++;

  h=makeHarness({result:{results:[]}}); await h.run();
  assert.deepEqual(h.calls.toast,[]); assertions++;
  assert.ok(h.calls.messages.some(m=>String(m).includes('queued because synchronization could not be confirmed'))); assertions++;

  h=makeHarness({online:false}); await h.run();
  assert.deepEqual(h.calls.toast,[]); assertions++;
  assert.equal(h.calls.requests.length,0); assertions++;
  assert.ok(h.calls.messages.some(m=>String(m).includes('queued on this device'))); assertions++;

  h=makeHarness({throwError:new Error('network down')}); await h.run();
  assert.deepEqual(h.calls.toast,[]); assertions++;
  assert.ok(h.calls.messages.some(m=>String(m).includes('queued because synchronization could not be confirmed'))); assertions++;
  h=makeHarness({result:{results:[{operation_id:'wrong',task_id:'task-1',action:'take',status:'applied'}]}}); await h.run();
  assert.deepEqual(h.calls.toast,[]); assertions++;
  assert.equal(h.calls.offline,1); assertions++;
  // Exercise actual replayPending handler, not a second implementation of it.
  let replayFn;
  function findReplay(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(sourceFile) === 'replayPending') replayFn = node.initializer;
    ts.forEachChild(node,findReplay);
  }
  findReplay(sourceFile);
  const replayCode=ts.transpileModule(`const replayPending = ${replayFn.getText(sourceFile)};`, {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
  function replayHarness(initial,{approve=true,storage=true,transport='applied'}={}) {
    const sent=[],writes=[],errors=[];let queue=initial;
    const ctx={online:true,syncing:false,busyTaskId:null,canRunAnyMobileAction:true,pending:initial,
      setSyncing:()=>{},setActionError:e=>errors.push(e),setMessage:()=>{},setEvidenceMessage:()=>{},setStorageAvailable:()=>{},
      window:{confirm:()=>approve},ui:s=>s,locale:'en-GB',storageKeys:{pending:'queue'},
      writeStored:(k,v)=>{writes.push(JSON.parse(JSON.stringify(v)));return storage},setPending:v=>{queue=v},persistPending:v=>{queue=v;return true},
      countLabel:()=>'',getDeviceId:()=> 'device-test',mobileExecutionQuery:{refetch:async()=>({isError:false})},
      ApiError:class ApiError extends Error{},apiRequest:async(path,options)=>{const b=JSON.parse(options.body);sent.push(b);if(transport==='uncertain')throw new Error('connection lost');return {results:[{...b.operations[0],status:transport,error:'temporary'}]}}};
    vm.runInNewContext(replayCode+'\nthis.replayPending = replayPending;',ctx);
    return {sent,writes,errors,queue:()=>queue,run:explicit=>ctx.replayPending(explicit)};
  }
  const original={operation_id:'op-A',task_id:'task-1',action:'take',created_at:'2026-01-01'};
  let r=replayHarness([original],{transport:'failed'});await r.run(false);
  assert.equal(r.queue()[0].confirmed_failed,true); assertions++;
  const failed=r.queue()[0];r=replayHarness([failed]);await r.run(false);assert.equal(r.sent.length,0);assert.equal(r.queue().length,1);assertions+=2;
  r=replayHarness([failed],{approve:false});await r.run(true);assert.equal(r.sent.length,0);assertions++;
  r=replayHarness([failed],{storage:false});await r.run(true);assert.equal(r.sent.length,0);assertions++;
  r=replayHarness([failed],{transport:'uncertain'});await r.run(true);
  assert.equal(r.writes[0][0].operation_id,'op-A:r');assert.equal(r.sent[0].request_id,'op-A:r');assert.equal(r.queue()[0].operation_id,'op-A:r');assertions+=3;
  r=replayHarness(r.queue());await r.run(false);assert.equal(r.sent[0].request_id,'op-A:r');assert.equal(r.queue().length,0);assertions+=2;
  r=replayHarness([failed]);await r.run(true);assert.equal(r.sent[0].request_id,'op-A:r');assert.equal(r.queue().length,0);assertions+=2;
  console.log(`FT200 Mobile Take Task viewport toast: ${assertions}/${assertions} PASS`);
})().catch(e=>{console.error(e);process.exitCode=1;});
