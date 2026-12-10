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
let permission=true, movementPermission=false, shipmentPermission=false, purchasePermission=false, insightsPermission=false, transferPermission=false, catalogPermission=false, activeIdentity={userId:user,tenantId:tenant}, activeSid=sid, unavailable=0;
const position={product_id:randomUUID(),storage_location_id:randomUUID(),product_name:'Fixture towels',storage_location_name:'Fixture store'};
const threadId=randomUUID();
const thread={id:threadId,version:2,created_at:'2026-12-10T00:00:00Z',updated_at:'2026-12-10T00:00:00Z',turns:[{created_at:'2026-12-10T00:00:00Z',question:'First fixture answer',historical:true,selection:position,evidence:{found:false,position:null}},{created_at:'2026-12-10T00:00:01Z',question:'Exact recovered fixture answer',historical:true,selection:position,evidence:{found:false,position:null}}]};
class ApiError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code;}}
const supplierId=randomUUID(),supplierId2=randomUUID();
const calls=[], results=new Map();let lastBody, responseThread=thread;let responseMode='commit-lost', lastId, scope, recoveryDenied=false, heldSend=null, cancelResult='not_confirmed', cancelCalls=[];
async function apiRequest(url,opts={}){
  const method=opts.method||'GET';calls.push({url,method});
  if(url.startsWith('/stock-agent/purchase-order-products'))return {positions:[{...position,storage_location_id:null,storage_location_name:''}],truncated:false};
  if(url.startsWith('/stock-agent/purchase-order-suppliers'))return {suppliers:[{supplier_id:supplierId,supplier_name:'Fixture supplier'}],truncated:false};
  if(url.startsWith('/stock-agent/shipment-suppliers'))return {suppliers:[{supplier_id:supplierId,supplier_name:'Fixture supplier'},{supplier_id:supplierId2,supplier_name:'Fixture supplier'}],truncated:false};
  if(url.startsWith('/stock-agent/shipment-positions'))return {positions:[position],truncated:false};
  if(url.startsWith('/stock-agent/historical-positions'))return {positions:[position],truncated:false};
  if(url.startsWith('/stock-agent/page-positions'))return {positions:[position],truncated:false};
  if(url==='/stock-agent/conversations'&&method==='POST'){
    lastId=opts.idempotencyKey;lastBody=JSON.parse(opts.body);
    assert.ok(H.readRecoveryPointers(scope,storage).some(p=>p.id===lastId&&p.state==='pending'),'pointer persisted before POST');
    if(responseMode==='commit-lost'||responseMode==='success')results.set(lastId,{status:'saved',conversation:responseThread,turn_index:responseThread.turns.length-1});
    if(responseMode==='success')return responseThread;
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
const {StockAgentSession,MovementResult,ShipmentResult,PurchaseOrderResult,ReplenishmentResult,WarehouseResult,TransferResult,CatalogResult}=compile('components/agent/TenantStockAgent.tsx',{
  react,'react/jsx-runtime':jsxRuntime,'react-router':{Link:'Link',useLocation:()=>({pathname:'/stock',search:''})},
  '../../lib/api':{apiRequest,ApiError},'../../lib/auth':{getAccessToken:()=> 'fixture-token',getCurrentTenantSessionId:()=>activeSid,getTenantObservabilityIdentity:()=>activeIdentity},
  '../../lib/permissions':{hasPermission:p=>['products.read','suppliers.read','supplier_catalog.read'].includes(p)?catalogPermission:p==='stock_transfers.read'?transferPermission:p==='insights.read'?insightsPermission:p==='purchase_orders.read'?purchasePermission:p==='stock_movements.read'?movementPermission:p==='shipments.read'||p==='shipment_items.read'?shipmentPermission:permission,TENANT_PERMISSIONS:{STOCK_READ:'stock.read',PRODUCTS_READ:'products.read',SUPPLIERS_READ:'suppliers.read',SUPPLIER_CATALOG_READ:'supplier_catalog.read',STOCK_TRANSFERS_READ:'stock_transfers.read',INSIGHTS_READ:'insights.read',PURCHASE_ORDERS_READ:'purchase_orders.read',STOCK_MOVEMENTS_READ:'stock_movements.read',SHIPMENTS_READ:'shipments.read',SHIPMENT_ITEMS_READ:'shipment_items.read'},TENANT_PERMISSION_SNAPSHOT_EVENT:'fixture'},
  '../../i18n/I18nContext':{useAppTranslation:()=>({locale:'en-US'})},'./TenantStockAgent.css':{},'../../lib/stockAgentRecovery':H,'./stockAgentPageContext':C
},'\nexport { StockAgentSession, MovementResult, ShipmentResult, PurchaseOrderResult, ReplenishmentResult, WarehouseResult, TransferResult, CatalogResult };');
function render(){cursor=0;effects=[];const tree=StockAgentSession({identity,movementAllowed:movementPermission,shipmentAllowed:shipmentPermission,purchaseAllowed:shipmentPermission&&purchasePermission,pathname:'/stock',pageContext:`product_id=${position.product_id}`,onUnavailable:()=>{unavailable++;}});effects.forEach(f=>f());return tree;}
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
  await test('movement selector hidden without additional permission; ordinary stock mode remains available',async()=>{
    H.clearStockAgentRecovery();remount();const tree=await open();assert.ok(!textOf(tree).includes('Latest stock movements (up to 20)'));
  });
  const movementEvidence={scope:'latest_movements',limit:20,truncated:true,rows:[{id:randomUUID(),created_at:'2026-12-10T00:00:00Z',change:'-1.250',movement_kind:'consumption',unit:'pcs',unit_source:'historical_snapshot'}],summary:{inbound_rows:0,outbound_rows:1,no_change_rows:0,by_unit:[{unit:'pcs',unit_source:'historical_snapshot',inbound:'0.000',outbound:'1.250',net:'-1.250'}]}};
  await test('movement mode invalidates prior consent, requires explicit renewed consent and sends bound operation',async()=>{
    movementPermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_stock_movements',question:'Latest movements?',evidence:movementEvidence}]};
    H.clearStockAgentRecovery();remount();let tree=await open();button(tree,'Use stock from this page').props.onClick();tree=await settle();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Latest movements?'}});tree=render();node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);
    node(tree,n=>n.type==='select'&&n.props.value==='read_stock_position').props.onChange({target:{value:'read_stock_movements'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('up to 20 recorded movements'));
    node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_stock_movements');assert.equal(lastBody.selection.product_id,position.product_id);assert.ok(flatten(tree).some(n=>n.type===MovementResult));
  });
  await test('movement result renders scope, signed precision, classification, source and filtered link; no total-history claim',()=>{
    const result=MovementResult({evidence:movementEvidence,selection:position,hr:false,locale:'en-US'});const text=textOf(result);
    assert.ok(text.includes('Summary of displayed rows only'));assert.ok(text.includes('Older movements omitted'));assert.ok(text.includes('-1.250'));assert.ok(text.includes('Consumption'));assert.ok(text.includes('Recorded unit'));
    assert.equal(node(result,n=>n.type==='Link').props.to,`/stock-movements?product_id=${position.product_id}&storage_location_id=${position.storage_location_id}`);
    assert.equal(C.stockAgentMovementLink('invalid',position.storage_location_id),null);
    const empty=MovementResult({evidence:{...movementEvidence,truncated:false,rows:[],summary:{inbound_rows:0,outbound_rows:0,no_change_rows:0,by_unit:[]}},selection:position,hr:true,locale:'hr-HR'});assert.ok(textOf(empty).includes('Nema evidentiranih kretanja'));
  });
  await test('revocation hides movement turn including prompt even if stale UI state still contains it',()=>{
    movementPermission=false;const tree=render();assert.ok(!textOf(tree).includes('Latest movements?'));assert.ok(!flatten(tree).some(n=>n.type===MovementResult));assert.ok(!textOf(tree).includes('Latest stock movements (up to 20)'));
  });
  await test('historical search is explicit and permission scoped; selects movement mode without implicit consent',async()=>{
    movementPermission=true;H.clearStockAgentRecovery();remount();let tree=await open();
    node(tree,n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'Fixture towels'}});tree=render();
    button(tree,'Search historical positions').props.onClick();tree=await settle();
    assert.ok(calls.some(x=>x.url==='/stock-agent/historical-positions?q=Fixture%20towels'&&x.method==='GET'));
    assert.ok(flatten(tree).some(n=>n.type==='select'&&n.props.value==='read_stock_movements'));
    node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value===`${position.product_id}:${position.storage_location_id}`)).props.onChange({target:{value:`${position.product_id}:${position.storage_location_id}`}});tree=render();
    node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Movements by range?'}});tree=render();
    assert.ok(button(tree,'Ask assistant').props.disabled);
  });
  await test('range validation and consent invalidation prevent accidental send; exact dates bound to POST',async()=>{
    let tree=render();const dates=()=>flatten(tree).filter(n=>n.type==='input'&&n.props.type==='date');
    dates()[0].props.onChange({target:{value:'2026-12-01'}});tree=render();
    assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('Enter a valid start'));
    dates()[1].props.onChange({target:{value:'2026-12-22'}});tree=render();
    node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);
    dates()[1].props.onChange({target:{value:'2026-12-23'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);
    node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();
    const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();
    assert.equal(sendCount(),before+1);assert.deepEqual(lastBody.movement_range,{start_date:'2026-12-01',end_date_exclusive:'2026-12-23'});assert.equal(lastBody.operation,'read_stock_movements');
  });
  await test('range render distinguishes full matching totals and truncated detail rows; legacy wording preserved',()=>{
    const evidence={...movementEvidence,scope:'movement_range',range:{start_date:'2026-12-01',end_date_exclusive:'2026-12-22'},matched_rows:21};
    const result=MovementResult({evidence,selection:position,hr:false,locale:'en-US'}),text=textOf(result);
    assert.ok(text.includes('2026-12-01'));assert.ok(text.includes('end excluded'));assert.ok(text.includes('21 matching rows'));assert.ok(text.includes('Totals cover every matching recorded row'));assert.ok(text.includes('Only the latest 20 detail rows'));assert.ok(!text.includes('Summary of displayed rows only'));
    assert.equal(node(result,n=>n.type==='Link').props.to,`/stock-movements?product_id=${position.product_id}&storage_location_id=${position.storage_location_id}`);
    assert.equal(C.validMovementRange('2024-02-29','2024-03-01'),true);assert.equal(C.validMovementRange('2026-02-29','2026-03-01'),false);assert.equal(C.validMovementRange('2025-01-01','2026-01-03'),false);
  });
  const shipmentEvidence={scope:'latest_shipment_lines',limit:20,truncated:true,counts:{pending:0,partial:0,received:1},rows:[{id:randomUUID(),shipment_id:randomUUID(),status:'received',delivery_date:'2026-12-30',supplier_name:'Fixture supplier',unit:'pcs',ordered:'10.125',received:'8.25',unreceived:'1.875',open_quantity:'0'}]};
  await test('shipment search and explicit consent bind operation; no movement date leaked into shipment POST',async()=>{
    shipmentPermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_shipment_lines',question:'Shipment question',evidence:shipmentEvidence}]};
    H.clearStockAgentRecovery();remount();let tree=await open();node(tree,n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'Fixture supplier'}});tree=render();
    button(tree,'Search shipment positions by product, location or supplier').props.onClick();tree=await settle();assert.ok(calls.some(x=>x.url==='/stock-agent/shipment-positions?q=Fixture%20supplier'));
    node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value===`${position.product_id}:${position.storage_location_id}`)).props.onChange({target:{value:`${position.product_id}:${position.storage_location_id}`}});tree=render();
    node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Shipment question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('All suppliers for the selected position'));
    node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_shipment_lines');assert.equal(lastBody.selection.product_id,position.product_id);assert.ok(!('movement_range' in lastBody));assert.ok(flatten(tree).some(n=>n.type===ShipmentResult));
  });
  await test('shipment renderer distinguishes received difference and open quantity, links actual shipment and labels line cap',()=>{
    const result=ShipmentResult({evidence:shipmentEvidence,hr:false});const txt=textOf(result);assert.ok(txt.includes('all suppliers'));assert.ok(txt.includes('not unique shipments'));assert.ok(txt.includes('Unreceived difference: 1.875 pcs'));assert.ok(txt.includes('Open quantity: 0 pcs'));assert.ok(txt.includes('Older lines omitted'));assert.equal(node(result,n=>n.type==='Link').props.to,`/shipments?shipmentId=${shipmentEvidence.rows[0].shipment_id}`);
  });
  await test('shipment permission revoked hides stale shipment turn and operation',()=>{shipmentPermission=false;const tree=render();assert.ok(!textOf(tree).includes('Shipment question'));assert.ok(!flatten(tree).some(n=>n.type===ShipmentResult));assert.ok(!textOf(tree).includes('Latest shipment lines (all suppliers, up to 20)'));});
  const filteredEvidence={...shipmentEvidence,scope:'filtered_shipment_lines',limit:50,truncated:false,filter:{status:'overdue',as_of:'2026-12-31',supplier_id:supplierId,from_date:'2026-12-01',through_date:'2026-12-30'},summary:{matched_rows:1,open_rows:1,overdue_rows:1,undated_open_rows:0,unknown_unit_rows:0,by_unit:[{unit:'pcs',ordered:'10.125',received:'3.25',open_quantity:'6.875',overdue_quantity:'6.875'}]},counts:{pending:0,partial:1,received:0},rows:[{...shipmentEvidence.rows[0],supplier_id:supplierId,status:'partial',received:'3.25',open_quantity:'6.875',unreceived:'6.875',overdue:true}]};
  await test('filtered shipment controls bind exact supplier, reference date and date bounds; consent invalidated on change',async()=>{
    shipmentPermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_shipment_lines',question:'Filtered question',evidence:filteredEvidence}]};
    H.clearStockAgentRecovery();remount();let tree=await open();node(tree,n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'Fixture supplier'}});tree=render();button(tree,'Search shipment positions by product, location or supplier').props.onClick();tree=await settle();
    const choose=(val)=>{node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value===val)).props.onChange({target:{value:val}});tree=render();};
    choose(`${position.product_id}:${position.storage_location_id}`);choose('filtered');choose('overdue');
    node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Filtered question'}});tree=render();
    button(tree,'Load suppliers for selected position').props.onClick();tree=await settle();assert.ok(calls.some(x=>x.url===`/stock-agent/shipment-suppliers?product_id=${position.product_id}&storage_location_id=${position.storage_location_id}`));
    choose(supplierId);const confirm=()=>{node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();};
    confirm();assert.ok(button(tree,'Ask assistant').props.disabled);
    const setDate=(i,value)=>{flatten(tree).filter(x=>x.type==='input'&&x.props.type==='date')[i].props.onChange({target:{value}});tree=render();};
    setDate(0,'2026-12-31');setDate(1,'2026-12-01');setDate(2,'2026-11-30');confirm();assert.ok(button(tree,'Ask assistant').props.disabled);
    setDate(2,'2026-12-30');confirm();assert.ok(!button(tree,'Ask assistant').props.disabled);
    choose(supplierId2);assert.ok(button(tree,'Ask assistant').props.disabled);choose(supplierId);confirm();assert.ok(!button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('up to 50 matching shipment lines'));
    const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.deepEqual(lastBody.shipment_filter,filteredEvidence.filter);assert.ok(!('movement_range' in lastBody));assert.ok(flatten(tree).some(n=>n.type===ShipmentResult));
  });
  await test('filtered shipment rendering labels current state, units, overdue, exact supplier and dates',()=>{
    const txt=textOf(ShipmentResult({evidence:filteredEvidence,hr:false}));assert.ok(txt.includes('Filtered shipment lines'));assert.ok(txt.includes('2026-12-31'));assert.ok(txt.includes('Exact supplier: Fixture supplier'));assert.ok(txt.includes('Totals by recorded unit'));assert.ok(txt.includes('Current recorded state, not a historical snapshot'));assert.ok(txt.includes('Open 6.875'));assert.ok(txt.includes('Overdue 6.875'));
    const unknown={...filteredEvidence,summary:{...filteredEvidence.summary,unknown_unit_rows:1,by_unit:[]},rows:[{...filteredEvidence.rows[0],unit:null}]};assert.ok(textOf(ShipmentResult({evidence:unknown,hr:false})).includes('Unknown original unit'));
  });
  await test('revocation hides filtered prompt and result as well as supplier filters',()=>{shipmentPermission=false;const tree=render();assert.ok(!textOf(tree).includes('Filtered question'));assert.ok(!flatten(tree).some(n=>n.type===ShipmentResult));});
  const poEvidence={scope:'purchase_order_lines',limit:50,product_name:'Fixture towels',filter:{status:'open',as_of:'2026-12-31',supplier_id:supplierId},summary:{matched_rows:1,unknown_balance_rows:1,overdue_unknown_rows:1,by_unit:[]},rows:[{id:randomUUID(),purchase_order_id:randomUUID(),po_number:'PO-123',supplier_id:supplierId,supplier_name:'Fixture supplier',status:'approved',expected_date:'2026-12-30',unit:'pcs',ordered:'10',received:null,remaining:null,open_commitment:null,overdue:null,links:[{id:randomUUID(),shipment_id:randomUUID(),storage_location_id:position.storage_location_id,storage_location_name:'Fixture store',unit:'kg',received:'3'}]}]};
  await test('purchase order product-only discovery, exact supplier and explicit consent bind request',async()=>{
    shipmentPermission=true;purchasePermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_purchase_order_lines',selection:{product_id:position.product_id,storage_location_id:null},question:'PO private question',evidence:poEvidence}]};H.clearStockAgentRecovery();remount();let tree=await open();node(tree,n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'Fixture supplier'}});tree=render();button(tree,'Search purchase order products by product, supplier or order number').props.onClick();tree=await settle();
    const choose=val=>{node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value===val)).props.onChange({target:{value:val}});tree=render();};choose(`${position.product_id}:null`);button(tree,'Load purchase order suppliers').props.onClick();tree=await settle();choose(supplierId);node(tree,n=>n.type==='input'&&n.props.type==='date').props.onChange({target:{value:'2026-12-31'}});tree=render();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'PO private question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('no assigned warehouse'));node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_purchase_order_lines');assert.deepEqual(lastBody.selection,{product_id:position.product_id,storage_location_id:null});assert.deepEqual(lastBody.purchase_order_filter,poEvidence.filter);assert.ok(!('shipment_filter' in lastBody));assert.ok(flatten(tree).some(n=>n.type===PurchaseOrderResult));
  });
  await test('purchase order renderer shows unknown balance and actual PO and receipt links',()=>{const t=PurchaseOrderResult({evidence:poEvidence,hr:false});assert.ok(textOf(t).includes('Unknown / incomparable'));assert.ok(textOf(t).includes('Fixture store'));assert.ok(flatten(t).some(x=>x.type==='Link'&&x.props.to===`/purchase-orders?purchaseOrderId=${poEvidence.rows[0].purchase_order_id}`));assert.ok(flatten(t).some(x=>x.type==='Link'&&x.props.to===`/shipments?shipmentId=${poEvidence.rows[0].links[0].shipment_id}`));});
  await test('purchase order permission revoked hides private prompt and result',()=>{purchasePermission=false;const t=render();assert.ok(!textOf(t).includes('PO private question'));assert.ok(!flatten(t).some(x=>x.type===PurchaseOrderResult));});
  const needEvidence={scope:'replenishment_need',as_of:'2026-12-10',stock:{...position,unit:'pcs',quantity_on_hand:'10',reserved_quantity:'4',projected_free_quantity:'6',usable_lot_quantity:'8',usable_free_quantity:'4',effective_min_quantity:'12'},inbound:{...filteredEvidence,filter:{status:'open',as_of:'2026-12-10'}},orders:poEvidence,summary:{planning_free_quantity:'4',minimum_gap_now:'8',known_location_open_inbound:'6.875',minimum_gap_if_inbound_arrives:'1.125',incomparable_inbound_rows:0,organization_known_approved_commitment:'20',organization_incomparable_order_rows:1}};
  await test('replenishment operation exact location, explicit consent and no unrelated filters',async()=>{
    shipmentPermission=true;purchasePermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_replenishment_need',selection:{product_id:position.product_id,storage_location_id:position.storage_location_id},question:'Need private question',evidence:needEvidence}]};H.clearStockAgentRecovery();remount();let tree=await open();button(tree,'Use stock from this page').props.onClick();tree=await settle();
    node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value==='read_replenishment_need')).props.onChange({target:{value:'read_replenishment_need'}});tree=render();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Need private question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('only assigned open shipments'));assert.ok(textOf(tree).includes('200 linked receipts'));node(tree,n=>n.type==='input'&&n.props.type==='checkbox'&&textOf(n)==='').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_replenishment_need');assert.deepEqual(lastBody.selection,{product_id:position.product_id,storage_location_id:position.storage_location_id});assert.ok(!('purchase_order_filter' in lastBody)&&!('shipment_filter' in lastBody));assert.ok(flatten(tree).some(n=>n.type===ReplenishmentResult));
  });
  await test('replenishment renderer separates warehouse scenario and organization PO commitment, unknown is not zero',()=>{const t=ReplenishmentResult({evidence:needEvidence,hr:false});assert.ok(textOf(t).includes('Minimum gap now: 8 pcs'));assert.ok(textOf(t).includes('Conditional gap if inbound arrives: 1.125 pcs'));assert.ok(textOf(t).includes('not added to warehouse inbound'));const unknown=ReplenishmentResult({evidence:{...needEvidence,summary:{...needEvidence.summary,minimum_gap_if_inbound_arrives:null}},hr:false});assert.ok(textOf(unknown).includes('Unknown / incomparable'));assert.ok(flatten(t).some(n=>n.type===ShipmentResult));assert.ok(flatten(t).some(n=>n.type===PurchaseOrderResult));});
  await test('replenishment permission revocation redacts question and result',()=>{purchasePermission=false;const t=render();assert.ok(!textOf(t).includes('Need private question'));assert.ok(!flatten(t).some(n=>n.type===ReplenishmentResult));});
  const warehouseEvidence={scope:'warehouse_replenishment',as_of:'2026-12-10',storage_location_id:position.storage_location_id,storage_location_name:'Fixture store',position_limit:30,inbound_limit:100,positions_evaluated:2,inbound_rows:0,counts:{reservation_deficit:1,remaining_gap:0,uncertain_inbound:1,conditional_coverage:0,at_minimum:0},rows:[{...needEvidence.stock,planning_free_quantity:'-1',minimum_gap_now:'13',known_location_open_inbound:'0',minimum_gap_if_inbound_arrives:'13',priority:'reservation_deficit',open_rows:0,overdue_rows:0,undated_open_rows:0,incomparable_inbound_rows:0,contributors:[]},{...needEvidence.stock,product_id:randomUUID(),product_name:'Fixture soap',unit:'kg',planning_free_quantity:'3',minimum_gap_now:'9',known_location_open_inbound:'0',minimum_gap_if_inbound_arrives:null,priority:'uncertain_inbound',open_rows:0,overdue_rows:0,undated_open_rows:0,incomparable_inbound_rows:1,contributors:[]}]};
  await test('warehouse operation confirms location anchor, scope and explicit consent without PO permission',async()=>{
    shipmentPermission=true;purchasePermission=false;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_warehouse_replenishment',selection:{product_id:position.product_id,storage_location_id:position.storage_location_id},question:'Warehouse private question',evidence:warehouseEvidence}]};H.clearStockAgentRecovery();remount();let tree=await open();button(tree,'Use stock from this page').props.onClick();tree=await settle();
    node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value==='read_warehouse_replenishment')).props.onChange({target:{value:'read_warehouse_replenishment'}});tree=render();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Warehouse private question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('Each page evaluates up to 15 existing positions'));assert.ok(textOf(tree).includes('up to 100 shipment line'));node(tree,n=>n.type==='input'&&n.props.type==='checkbox'&&textOf(n)==='').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_warehouse_replenishment');assert.deepEqual(lastBody.warehouse_filter,{page:1,search:'',include_planning:false});assert.deepEqual(lastBody.selection,{product_id:position.product_id,storage_location_id:position.storage_location_id});assert.ok(!('purchase_order_filter' in lastBody)&&!('shipment_filter' in lastBody));assert.ok(flatten(tree).some(n=>n.type===WarehouseResult));
  });
  await test('warehouse grouped results show per-unit quantities, unknown gap and permission-gated planning link',()=>{let t=WarehouseResult({evidence:warehouseEvidence,hr:false});assert.ok(textOf(t).includes('Negative available balance: 1'));assert.ok(textOf(t).includes('Fixture soap'));assert.ok(textOf(t).includes('Unknown / incomparable'));assert.ok(textOf(t).includes('not formal purchase recommendations'));assert.ok(!flatten(t).some(n=>n.type==='Link'&&n.props.to==='/replenishment-planning'));insightsPermission=true;t=WarehouseResult({evidence:warehouseEvidence,hr:false});assert.ok(flatten(t).some(n=>n.type==='Link'&&n.props.to==='/replenishment-planning'));insightsPermission=false;});
  await test('warehouse permission revocation redacts saved prompt and result',()=>{shipmentPermission=false;const t=render();assert.ok(!textOf(t).includes('Warehouse private question'));assert.ok(!flatten(t).some(n=>n.type===WarehouseResult));});
  await test('paged warehouse renderer labels page only and shows authorized historical plan separately',()=>{insightsPermission=true;const e={...warehouseEvidence,filter:{page:2,search:'soap',include_planning:true},has_more:true,saved_planning:{run_id:randomUUID(),status:'draft',created_at:'2026-12-08',items:[{id:randomUUID(),product_id:position.product_id,decision_status:'pending',unit:'pcs',recommended_purchase_quantity:'12.125',final_purchase_quantity:'10',transfer_covered_quantity:'2'}]}};let t=WarehouseResult({evidence:e,hr:false});assert.ok(textOf(t).includes('Page only 2'));assert.ok(textOf(t).includes('More pages available'));assert.ok(textOf(t).includes('Saved planning snapshot (not live recommendation)'));assert.ok(textOf(t).includes('12.125'));assert.ok(flatten(t).some(n=>n.type==='Link'&&n.props.to==='/replenishment-planning?run_id='+e.saved_planning.run_id));insightsPermission=false;t=WarehouseResult({evidence:e,hr:false});assert.ok(!textOf(t).includes('12.125'));});
  await test('priority display limits visible product rows while retaining whole page counts',()=>{const t=WarehouseResult({evidence:{...warehouseEvidence,filter:{page:1,search:'',include_planning:false,priority:'uncertain_inbound'}},hr:false});assert.ok(textOf(t).includes('Displayed priority'));assert.ok(textOf(t).includes('Fixture soap'));assert.ok(!textOf(t).includes('Negative available balance: 1'));});
  const transferEvidence={scope:'stock_transfer_lines',filter:{direction:'incoming',status:'executed'},stock:{...position,unit:'pcs',planning_free_quantity:'4',minimum_gap_now:'8'},rows:[{id:randomUUID(),transfer_id:randomUUID(),direction:'incoming',status:'executed',quantity:'3.375',unit:'pcs',from_location_name:'Other store',to_location_name:'Fixture store',created_at:'2026-12-01T10:00:00Z',executed_at:'2026-12-02T10:00:00Z',cancelled_at:null}],summary:{matched_rows:1,unknown_unit_rows:0,groups:[{direction:'incoming',status:'executed',quantity:'3.375',unit:'pcs',rows:1}]},reconciliation:'executed_already_in_stock_drafts_not_committed_cancelled_excluded'};
  await test('transfer operation requires permission, explicit selection and renewed consent on filter change',async()=>{
    shipmentPermission=false;purchasePermission=false;movementPermission=false;transferPermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_stock_transfers',selection:{product_id:position.product_id,storage_location_id:position.storage_location_id},question:'Transfer private question',evidence:transferEvidence}]};H.clearStockAgentRecovery();remount();let tree=await open();button(tree,'Use stock from this page').props.onClick();tree=await settle();const choose=val=>{node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value===val)).props.onChange({target:{value:val}});tree=render();};choose('read_stock_transfers');node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Transfer private question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('up to 50 recorded transfer lines'));const confirm=()=>{node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();};confirm();assert.ok(!button(tree,'Ask assistant').props.disabled);choose('incoming');assert.ok(button(tree,'Ask assistant').props.disabled);choose('executed');confirm();const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_stock_transfers');assert.deepEqual(lastBody.transfer_filter,{direction:'incoming',status:'executed'});assert.ok(!('warehouse_filter' in lastBody));assert.ok(flatten(tree).some(n=>n.type===TransferResult));
  });
  await test('transfer renderer separates recorded transfers from gap and links actual record',()=>{const t=TransferResult({evidence:transferEvidence,hr:false});assert.ok(textOf(t).includes('Minimum gap now: 8 pcs'));assert.ok(textOf(t).includes('Executed transfers are already reflected in stock'));assert.ok(textOf(t).includes('3.375'));assert.ok(flatten(t).some(n=>n.type==='Link'&&n.props.to==='/stock-transfers?transfer_id='+transferEvidence.rows[0].transfer_id));});
  await test('transfer permission revocation hides prior private prompt and result',()=>{transferPermission=false;const t=render();assert.ok(!textOf(t).includes('Transfer private question'));assert.ok(!flatten(t).some(n=>n.type===TransferResult));assert.ok(!flatten(t).some(n=>n.type==='option'&&n.props.value==='read_stock_transfers'));});
  const catalogEvidence={scope:'product_procurement_context',product:{id:position.product_id,name:'Fixture towel',sku:'TOWEL',unit:'pcs',category:'Linen'},related_products:[{id:randomUUID(),name:'Variant A',sku:'VAR',unit:'pcs',category:'Linen',relation:'variant'}],supplier_catalog:[{id:randomUUID(),supplier_id:randomUUID(),supplier_name:'Fixture supplier',active:true,preferred:true,lead_time_days:7,min_order_quantity:'2.125'}],legacy_supplier:null,stock:{...position,unit:'pcs',planning_free_quantity:'4',minimum_gap_now:'8'},interpretation:'catalog_relationships_not_purchase_commitments'};
  await test('catalog operation requires explicit consent and exact stock position',async()=>{
    catalogPermission=true;responseMode='success';responseThread={...thread,version:1,turns:[{...thread.turns[0],operation:'read_product_procurement_context',selection:{product_id:position.product_id,storage_location_id:position.storage_location_id},question:'Catalog private question',evidence:catalogEvidence}]};H.clearStockAgentRecovery();remount();let tree=await open();button(tree,'Use stock from this page').props.onClick();tree=await settle();node(tree,n=>n.type==='select'&&flatten(n).some(x=>x.type==='option'&&x.props.value==='read_product_procurement_context')).props.onChange({target:{value:'read_product_procurement_context'}});tree=render();node(tree,n=>n.type==='textarea').props.onChange({target:{value:'Catalog private question'}});tree=render();assert.ok(button(tree,'Ask assistant').props.disabled);assert.ok(textOf(tree).includes('up to 50 supplier catalog records'));node(tree,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});tree=render();assert.ok(!button(tree,'Ask assistant').props.disabled);const before=sendCount();node(tree,n=>n.type==='form'&&flatten(n).some(x=>x.type==='textarea')).props.onSubmit({preventDefault(){}});tree=await settle();assert.equal(sendCount(),before+1);assert.equal(lastBody.operation,'read_product_procurement_context');assert.deepEqual(lastBody.selection,{product_id:position.product_id,storage_location_id:position.storage_location_id});assert.ok(flatten(tree).some(n=>n.type===CatalogResult));
  });
  await test('catalog renderer shows variant and configured MOQ, links actual supplier, no commitment',()=>{const t=CatalogResult({evidence:catalogEvidence,hr:false});assert.ok(textOf(t).includes('Variant A'));assert.ok(textOf(t).includes('2.125'));assert.ok(textOf(t).includes('not purchase commitments'));assert.ok(flatten(t).some(n=>n.type==='Link'&&n.props.to==='/suppliers?supplier_id='+catalogEvidence.supplier_catalog[0].supplier_id));});
  await test('catalog permission revocation hides prior private prompt and result',()=>{catalogPermission=false;const t=render();assert.ok(!textOf(t).includes('Catalog private question'));assert.ok(!flatten(t).some(n=>n.type===CatalogResult));assert.ok(!flatten(t).some(n=>n.type==='option'&&n.props.value==='read_product_procurement_context'));});
  console.log(`${count}/${count} actual component-handler checks PASS (hook and HTTP doubles)`);
})().catch(err=>{console.error(err);process.exitCode=1;});
