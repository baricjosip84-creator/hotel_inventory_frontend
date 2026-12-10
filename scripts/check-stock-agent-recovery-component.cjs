// Execute the actual TSX handlers using deterministic hook/JSX and HTTP doubles.
// This complements real service tests; does NOT claim real React/browser/HTTP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { webcrypto, randomUUID } = require('node:crypto');
const root = path.join(__dirname,'../src');
const store = new Map();
const storage = { get length(){return store.size;}, key(i){return [...store.keys()][i]??null;}, getItem(k){return store.get(k)??null;}, setItem(k,v){store.set(k,String(v));}, removeItem(k){store.delete(k);} };
const env = { localStorage:storage, crypto:webcrypto, TextEncoder, URLSearchParams, console };
function compile(file, dependencies={}, suffix='') {
  const result=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8')+suffix,{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});
  assert.deepEqual((result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
  const mod={exports:{}};
  vm.runInNewContext(result.outputText,{...env,exports:mod.exports,require(n){assert.ok(Object.hasOwn(dependencies,n),n);return dependencies[n];}});
  return mod.exports;
}
const H=compile('lib/stockAgentRecovery.ts');
const C=compile('components/agent/stockAgentPageContext.ts');
let slots=[], cursor=0, effects=[], mounted=true;
const react={
  useState(initial){const i=cursor++; if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>{if(mounted)slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},
  useRef(initial){const i=cursor++;if(!slots[i])slots[i]={ref:{current:initial}};return slots[i].ref;},
  useEffect(cb,deps){const i=cursor++;const old=slots[i];if(!old||!deps||!old.deps||deps.some((d,j)=>!Object.is(d,old.deps[j]))){slots[i]={deps,cleanup:old?.cleanup};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=cb();});}}
};
const jsx=(type,props,key)=>({type,props,key});
const jsxRuntime={jsx,jsxs:jsx,Fragment:Symbol('Fragment')};
const user='fixture-user', tenant='fixture-tenant', sid='fixture-session', identity=`${tenant}:${user}:${sid}`;
let permission=true, activeIdentity={userId:user,tenantId:tenant}, activeSid=sid, unavailable=0;
const position={product_id:randomUUID(),storage_location_id:randomUUID(),product_name:'Fixture towels',storage_location_name:'Fixture store'};
const threadId=randomUUID();
const thread={id:threadId,version:2,created_at:'2026-12-10T00:00:00Z',updated_at:'2026-12-10T00:00:00Z',turns:[{created_at:'2026-12-10T00:00:00Z',question:'First fixture answer',historical:true,selection:position,evidence:{found:false,position:null}},{created_at:'2026-12-10T00:00:01Z',question:'Exact recovered fixture answer',historical:true,selection:position,evidence:{found:false,position:null}}]};
class ApiError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code;}}
const calls=[], results=new Map();let responseMode='commit-lost', lastId, scope, recoveryDenied=false, heldSend=null, cancelResult='not_confirmed', cancelCalls=[];
async function apiRequest(url,opts={}){
  const method=opts.method||'GET';calls.push({url,method});
  if(url.startsWith('/stock-agent/page-positions'))return {positions:[position],truncated:false};
  if(url==='/stock-agent/conversations'&&method==='POST'){
    lastId=opts.idempotencyKey;
    assert.ok(H.readRecoveryPointers(scope,storage).some(p=>p.id===lastId&&p.state==='pending'),'pointer persisted before POST');
    if(responseMode==='commit-lost'||responseMode==='success')results.set(lastId,{status:'saved',conversation:thread,turn_index:1});
    if(responseMode==='success')return thread;
    if(responseMode==='held') { results.set(lastId,{status:'in_progress'}); return new Promise((resolve,reject)=>{heldSend={resolve,reject};}); }
    if(responseMode==='definite')throw new ApiError('invalid',400,'AGENT_CONVERSATION_INVALID');
    throw new ApiError('interrupted',0);
  }
  if(url==='/stock-agent/request-cancel'&&method==='POST'){
    const body=JSON.parse(opts.body);cancelCalls.push({body,key:opts.idempotencyKey});
    assert.equal(body.expected_session_id,sid);assert.notEqual(opts.idempotencyKey,body.request_id);assert.equal(Object.keys(body).length,2);
    return {status:cancelResult};
  }
  if(url.startsWith('/stock-agent/request-result/')){
    if(recoveryDenied)throw new ApiError('disabled',503,'AGENT_CONVERSATION_DISABLED');
    return results.get(url.split('/').at(-1))||{status:'not_confirmed'};
  }
  if(url==='/stock-agent/conversations')return {conversations:[thread]};
  if(url===`/stock-agent/conversations/${threadId}`)return thread;
  throw Error('Unexpected request '+method+' '+url);
}
const {StockAgentSession}=compile('components/agent/TenantStockAgent.tsx',{
  react,'react/jsx-runtime':jsxRuntime,'react-router':{Link:'Link',useLocation:()=>({pathname:'/stock',search:''})},
  '../../lib/api':{apiRequest,ApiError},'../../lib/auth':{getAccessToken:()=> 'fixture-token',getCurrentTenantSessionId:()=>activeSid,getTenantObservabilityIdentity:()=>activeIdentity},
  '../../lib/permissions':{hasPermission:()=>permission,TENANT_PERMISSIONS:{STOCK_READ:'stock.read'},TENANT_PERMISSION_SNAPSHOT_EVENT:'fixture'},
  '../../i18n/I18nContext':{useAppTranslation:()=>({locale:'en-US'})},'./TenantStockAgent.css':{},'../../lib/stockAgentRecovery':H,'./stockAgentPageContext':C
},'\nexport { StockAgentSession };');
function render(){cursor=0;effects=[];const tree=StockAgentSession({identity,pathname:'/stock',pageContext:`product_id=${position.product_id}`,onUnavailable:()=>{unavailable++;}});effects.forEach(f=>f());return tree;}
function flatten(tree){if(!tree||typeof tree!=='object')return [];if(Array.isArray(tree))return tree.flatMap(flatten);return [tree,...flatten(tree.props?.children)];}
function textOf(x){if(typeof x==='string'||typeof x==='number')return String(x);if(Array.isArray(x))return x.map(textOf).join('');return x&&typeof x==='object'?textOf(x.props?.children):'';}
function button(tree,label){const found=flatten(tree).find(n=>n.type==='button'&&textOf(n)===label);assert.ok(found,'Missing button '+label);return found;}
function node(tree,filter){const found=flatten(tree).find(filter);assert.ok(found,'Missing fixture node');return found;}
async function settle(){for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,3));const tree=render();const panel=flatten(tree).find(n=>n.type==='section');if(!panel||!panel.props['aria-busy'])return tree;}throw Error('Component did not settle');}
async function open(){button(render(),'Stock assistant').props.onClick();return settle();}
function remount(){for(const s of slots)s?.cleanup?.();mounted=false;slots=[];mounted=true;return render();}
function sendCount(){return calls.filter(x=>x.method==='POST'&&x.url==='/stock-agent/conversations').length;}
async function ask(wait=true){let tree=render();button(tree,'Use stock from this page').props.onClick();tree=await settle();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'How many fixture towels?'}});tree=render();node(tree,n=>n.type==='input'&&n.props.type==='checkbox'&&textOf(n)==='').props.onChange({target:{checked:true}});tree=render();const form=node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea'));assert.ok(!button(tree,'Ask assistant').props.disabled);form.props.onSubmit({preventDefault(){}});if(wait)return settle();for(let i=0;i<100&&!heldSend;i++)await new Promise(r=>setTimeout(r,3));assert.ok(heldSend);return render();}
let count=0;
async function test(name,fn){await fn();console.log('PASS '+name);count++;}
(async()=>{
  scope=await H.recoveryScope(identity);
  await test('actual send handler persists request before POST; lost response blocks resend',async()=>{
    await open();const tree=await ask();assert.equal(sendCount(),1);assert.ok(button(tree,'Ask assistant').props.disabled);assert.equal(H.readRecoveryPointers(scope,storage)[0].id,lastId);
  });
  await test('new component after reload restores exact committed turn via GET, never POST',async()=>{
    const request=lastId;remount();const tree=await open();assert.equal(sendCount(),1);assert.ok(calls.some(x=>x.url===`/stock-agent/request-result/${request}`&&x.method==='GET'));assert.ok(textOf(tree).includes('Exact recovered fixture answer'));assert.ok(textOf(tree).includes('Recovered answer'));assert.ok(textOf(tree).includes('No new AI request was made'));assert.equal(H.readRecoveryPointers(scope,storage)[0].state,'saved');
  });
  await test('confirmed pointer survives close/reopen without new AI request',async()=>{
    node(render(),n=>n.type==='button'&&n.props['aria-label']==='Close assistant').props.onClick();const tree=await open();assert.ok(textOf(tree).includes('Recovered answer'));assert.equal(sendCount(),1);
  });
  await test('not_confirmed remains pending across remount; explicit discard only removes local hint',async()=>{
    H.clearStockAgentRecovery();const id=randomUUID();H.rememberPending(scope,id,storage);remount();let tree=await open();assert.ok(textOf(tree).includes('earlier request may still complete'));assert.ok(button(tree,'Ask assistant').props.disabled);assert.equal(sendCount(),1);
    node(tree,n=>n.type==='button'&&textOf(n).startsWith('Discard recovery link')).props.onClick();tree=await settle();assert.ok(textOf(tree).includes('Nothing was cancelled or resent'));assert.equal(H.readRecoveryPointers(scope,storage).length,0);assert.equal(sendCount(),1);
  });
  await test('not_confirmed then late committed response recovers exact result by explicit reload',async()=>{
    const id=randomUUID();H.rememberPending(scope,id,storage);remount();await open();results.set(id,{status:'saved',conversation:thread,turn_index:1});button(render(),'Reload history').props.onClick();const tree=await settle();assert.ok(textOf(tree).includes('Recovered answer'));assert.equal(sendCount(),1);
  });
  await test('previously confirmed but deleted/expired pointer drops without new request',async()=>{
    H.clearStockAgentRecovery();const id=randomUUID();H.rememberPending(scope,id,storage);H.markRecoverySaved(scope,id,storage);remount();const tree=await open();assert.ok(textOf(tree).includes('no longer available'));assert.equal(H.readRecoveryPointers(scope,storage).length,0);assert.equal(sendCount(),1);
  });
  await test('definite feature disable clears pointer and hides session through parent callback',async()=>{
    H.rememberPending(scope,randomUUID(),storage);recoveryDenied=true;remount();await open();assert.equal(unavailable,1);assert.equal(H.readRecoveryPointers(scope,storage).length,0);assert.equal(sendCount(),1);recoveryDenied=false;
  });
  await test('changed actor cannot open old session or trigger recovery',()=>{
    const before=calls.length;activeSid='other-session';remount();assert.equal(render(),null);assert.equal(calls.length,before);activeSid=sid;
  });
  await test('cancel control available during actual pending send; separate authenticated POST with exact correlation; no replay',async()=>{
    H.clearStockAgentRecovery();remount();await open();responseMode='held';cancelResult='cancelling';const before=sendCount();let tree=await ask(false);
    assert.equal(sendCount(),before+1);assert.equal(button(tree,'Request cancellation').props.disabled,false);
    button(tree,'Request cancellation').props.onClick();for(let i=0;i<20&&cancelCalls.length===0;i++)await new Promise(r=>setTimeout(r,3));await new Promise(r=>setTimeout(r,3));
    tree=render();assert.equal(cancelCalls.at(-1).body.request_id,lastId);assert.ok(textOf(tree).includes('Cancellation requested'));assert.ok(H.readRecoveryPointers(scope,storage).some(p=>p.id===lastId));
    results.set(lastId,{status:'cancelled'});heldSend.reject(new ApiError('cancelled',409,'AGENT_REQUEST_CANCELLED'));heldSend=null;tree=await settle();
    assert.ok(button(tree,'Ask assistant').props.disabled);button(tree,'Reload history').props.onClick();tree=await settle();assert.ok(textOf(tree).includes('Request cancelled before saving an answer'));assert.equal(H.readRecoveryPointers(scope,storage).length,0);assert.equal(sendCount(),before+1);
  });
  await test('reopened in-progress request can be cancelled but unconfirmed cancel keeps pointer and blocks send',async()=>{
    H.clearStockAgentRecovery();const id=randomUUID();H.rememberPending(scope,id,storage);results.set(id,{status:'in_progress'});remount();let tree=await open();const before=sendCount();assert.ok(textOf(tree).includes('Request is still processing'));
    cancelResult='not_confirmed';button(tree,'Request cancellation').props.onClick();for(let i=0;i<30&&cancelCalls.at(-1).body.request_id!==id;i++)await new Promise(r=>setTimeout(r,3));await new Promise(r=>setTimeout(r,3));tree=render();
    assert.ok(textOf(tree).includes('Cancellation was not confirmed'));assert.ok(button(tree,'Ask assistant').props.disabled);assert.equal(H.readRecoveryPointers(scope,storage)[0].id,id);assert.equal(sendCount(),before);
  });
  await test('proven failed request clears exact hint only; never triggers new AI POST',async()=>{
    const id=H.readRecoveryPointers(scope,storage)[0].id;results.set(id,{status:'failed'});const before=sendCount();button(render(),'Reload history').props.onClick();const tree=await settle();assert.ok(textOf(tree).includes('Request failed before saving an answer'));assert.equal(H.readRecoveryPointers(scope,storage).length,0);assert.equal(sendCount(),before);
  });
  await test('late cancellation cannot discard committed answer; committing remains uncertain until saved GET',async()=>{
    H.clearStockAgentRecovery();const id=randomUUID();H.rememberPending(scope,id,storage);results.set(id,{status:'committing'});remount();let tree=await open();const before=sendCount();assert.ok(textOf(tree).includes('Answer may be saving'));assert.ok(button(tree,'Ask assistant').props.disabled);
    cancelResult='committing';button(tree,'Request cancellation').props.onClick();await new Promise(r=>setTimeout(r,15));assert.equal(H.readRecoveryPointers(scope,storage)[0].state,'pending');
    results.set(id,{status:'saved',conversation:thread,turn_index:1});button(render(),'Reload history').props.onClick();tree=await settle();assert.ok(textOf(tree).includes('Recovered answer'));assert.equal(H.readRecoveryPointers(scope,storage)[0].state,'saved');assert.equal(sendCount(),before);
  });
  console.log(`${count}/${count} actual component-handler checks PASS (hook and HTTP doubles)`);
})().catch(err=>{console.error(err);process.exitCode=1;});
