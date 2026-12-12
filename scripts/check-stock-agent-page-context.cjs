// Run with the project-installed TypeScript. No React runtime or browser needed
// for the pure page-context and ambiguity rules. Not a component/browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.join(__dirname, '../src/components/agent');
const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX };
function compile(name) {
  const result = ts.transpileModule(fs.readFileSync(path.join(root, name), 'utf8'), { fileName: name, compilerOptions, reportDiagnostics: true });
  assert.deepEqual((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error), []);
  return result.outputText;
}
const mod = { exports: {} };
vm.runInNewContext(compile('stockAgentPageContext.ts'), { exports: mod.exports, URLSearchParams });
const { stockAgentPageContext: context, uniquePagePosition: choose, stockAgentProductLink: link, questionPositionIsStale: stale, stockAgentContextKey: contextKey, privateAgentMutationKey: privateKey, freshAgentRequestKey: freshKey, stockEvidenceMetrics: metrics } = mod.exports;
const id='10000000-0000-4000-8000-0000000000ab';
const other='20000000-0000-4000-8000-0000000000cd';
const stock=`stock_id=${id}`, product=`product_id=${other}`;
const cases = [
  ['stock deep link',()=>assert.equal(context('/stock','?'+stock),stock)],
  ['product deep link',()=>assert.equal(context('/stock','?'+product),product)],
  ['both retained with canonical order',()=>assert.equal(context('/stock/','?'+product+'&'+stock),stock+'&'+product)],
  ['uppercase UUID normalized',()=>assert.equal(context('/stock','?stock_id='+id.toUpperCase()),stock)],
  ['unrelated and sensitive fields dropped',()=>assert.equal(context('/stock','?'+stock+'&token=fixture&tenant_id='+other),stock)],
  ['different page ignored',()=>assert.equal(context('/shipments','?'+stock),'')],
  ['platform route ignored',()=>assert.equal(context('/platform/stock','?'+stock),'')],
  ['malformed UUID denied',()=>assert.equal(context('/stock','?stock_id=bad&'+product),'')],
  ['duplicate UUID denied',()=>assert.equal(context('/stock','?'+stock+'&'+stock),'')],
  ['missing hint returns empty',()=>assert.equal(context('/stock','?q=soap'),'')],
  ['single position proposed',()=>assert.equal(choose({positions:[id],truncated:false}),id)],
  ['no position not proposed',()=>assert.equal(choose({positions:[],truncated:false}),null)],
  ['multiple positions not proposed',()=>assert.equal(choose({positions:[id,other],truncated:false}),null)],
  ['truncated position not proposed',()=>assert.equal(choose({positions:[id],truncated:true}),null)],
  ['evidence link opens existing product filter',()=>assert.equal(link(id),'/stock?product_id='+id)],
  ['evidence link rejects non-UUID and URL injection',()=>{assert.equal(link('https://outside.test'),null);assert.equal(link(id+'&tenant_id=bad'),null);assert.equal(link(null),null);}],
  ['question proposal stays current for unchanged question',()=>assert.equal(stale('How many towels?', ' How many towels? '),false)],
  ['edited question invalidates derived selection',()=>assert.equal(stale('How many towels?', 'How many soap?'),true)],
  ['manual selection is independent of question lookup',()=>assert.equal(stale(null,'How many soap?'),false)],
  ['existing product-filter pages supported',()=>{ for(const path of ['/products','/purchase-orders','/procurement-recommendations','/stock-transfers','/stock-movements']) assert.equal(context(path,'?'+product),product); }],
  ['movement location and product combine',()=>assert.equal(context('/stock-movements','?storage_location_id='+id+'&'+product),product+'&storage_location_id='+id)],
  ['existing movement aliases supported',()=>assert.equal(context('/stock-movements','?productId='+other+'&storageLocationId='+id),product+'&storage_location_id='+id)],
  ['ambiguous aliases and repeated location rejected',()=>{assert.equal(context('/stock-movements','?'+product+'&productId='+other),'');assert.equal(context('/stock-movements','?storage_location_id='+id+'&storage_location_id='+id),'');}],
  ['transfer from/to filters are not stock location hints',()=>assert.equal(context('/stock-transfers','?from_storage_location_id='+id+'&to_storage_location_id='+other+'&'+product),product)],
  ['stock ID and arbitrary fields ignored outside stock',()=>assert.equal(context('/products','?'+stock+'&token=fixture'),'')],
  ['route change invalidates prior same-product context',()=>assert.notEqual(contextKey('/products',product),contextKey('/stock',product))],
  ['private request requires opaque secure UUID',()=>{assert.equal(privateKey({randomUUID:()=>id}),id);assert.throws(()=>privateKey({}));assert.throws(()=>privateKey({randomUUID:()=> 'not-a-uuid'}));}],
  ['fresh request key encodes time with secure UUID randomness',()=>{const t=Date.now();const key=freshKey({randomUUID:()=>id},t);assert.match(key,/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);assert.equal(parseInt(key.slice(0,8)+key.slice(9,13),16),t);assert.equal(key.slice(15),id.slice(15));assert.throws(()=>freshKey({},t));assert.throws(()=>freshKey({randomUUID:()=>id},-1));}],
  ['all private mutations explicitly bypass shared body fingerprint cache without disabling idempotency',()=>{const source=fs.readFileSync(path.join(root,'TenantStockAgent.tsx'),'utf8');assert.equal((source.match(/idempotencyKey: privateAgentMutationKey\(\)/g)||[]).length,3);assert.ok(source.includes('idempotencyKey: requestId'));assert.ok(!source.includes('skipIdempotencyKey'));const api=fs.readFileSync(path.join(root,'../../lib/api.ts'),'utf8');assert.ok(api.includes("if (options.idempotencyKey || headers.has('Idempotency-Key')) return null;"));}],
  ['ambiguous send/delete failure requires reload',()=>{const source=fs.readFileSync(path.join(root,'TenantStockAgent.tsx'),'utf8');assert.ok(source.includes('mutation && (reason.status === 0 || reason.status === 409 || reason.status >= 500 || [408, 425, 499].includes(reason.status))'));assert.ok(source.includes('if (!review || !deletePending || uncertain || !valid()'));assert.ok(source.includes('latestDeleteReview.current !== review'));assert.ok(source.includes('currentThread.current?.version !== review.version'));assert.ok(source.includes('?expected_version=${review.version}'));assert.equal((source.match(/}, true\);/g)||[]).length,2);}],
  ['retention-protected deletion has explicit bilingual feedback',()=>{const source=fs.readFileSync(path.join(root,'TenantStockAgent.tsx'),'utf8');assert.ok(source.includes("reason.code === 'AGENT_CONVERSATION_RETENTION_PROTECTED'"));assert.ok(source.includes('Razgovor nije moguće izbrisati zbog pravila čuvanja podataka.'));}],
  ['old history only displays recorded on-hand, not fabricated zeros',()=>{const out=metrics({quantity_on_hand:'20'});assert.equal(out.length,1);assert.equal(out[0].value,'20');}],
  ['new evidence preserves zero, negative and decimal strings',()=>{const out=metrics({quantity_on_hand:'5.125',reserved_quantity:'6',projected_free_quantity:'-0.875',usable_lot_quantity:'0',usable_free_quantity:'-6',effective_min_quantity:'2'});assert.equal(out.length,6);assert.equal(out.map(x=>x.value).join(','),'5.125,6,-0.875,0,-6,2');}],
  ['malformed metrics are not rendered as stock facts',()=>assert.equal(metrics({quantity_on_hand:'5',reserved_quantity:'NaN',usable_free_quantity:'1e9',effective_min_quantity:null}).length,1)],
  ['send correlation is a secure persisted key used by the same POST',()=>{const source=fs.readFileSync(path.join(root,'TenantStockAgent.tsx'),'utf8');assert.ok(source.includes('const requestId = freshAgentRequestKey();'));assert.ok(source.includes('pendingRequest.current = requestId;'));assert.ok(source.indexOf('rememberPending(scope, requestId)')<source.indexOf('idempotencyKey: requestId')); assert.ok(source.includes('idempotencyKey: requestId'));}],
  ['recovery uses read-only endpoint and blocks unconfirmed resend',()=>{const source=fs.readFileSync(path.join(root,'TenantStockAgent.tsx'),'utf8');assert.ok(source.includes('`${BASE}/request-result/${pointer.id}`'));assert.ok(source.includes("result.status === 'saved'"));assert.ok(source.includes('no request will be resent automatically'));assert.ok(source.includes('|| uncertain) return;'));}],
  ['assistant TSX transpile diagnostics clear' ,()=>compile('TenantStockAgent.tsx')]
];
const suggest=mod.exports.suggestStockAgentRead;
const all=mod.exports.stockAgentReadSuggestions.map(x=>x.id);
for (const [en,hr,id] of [
  ['Current stock for towels','Trenutna zaliha ručnika','read_stock_position'],
  ['Stock movement history','Povijest kretanja zaliha','read_stock_movements'],
  ['Which deliveries are late?','Koje isporuke kasne?','read_shipment_lines'],
  ['Open purchase orders','Otvorene narudžbenice','read_purchase_order_lines'],
  ['What should we order?','Što trebamo naručiti?','read_replenishment_need'],
  ['Warehouse shortages','Manjak cijelog skladišta','read_warehouse_replenishment'],
  ['Recorded stock transfers','Evidentirani transferi zaliha','read_stock_transfers'],
  ['Which supplier has this product?','Koji dobavljač ima ovaj proizvod?','read_product_procurement_context']
]) {
  cases.push([`local EN suggestion ${id}`,()=>assert.equal(JSON.stringify(suggest(en,all).options.map(x=>x.id)),JSON.stringify([id]))]);
  cases.push([`local HR suggestion ${id}`,()=>assert.equal(JSON.stringify(suggest(hr,all).options.map(x=>x.id)),JSON.stringify([id]))]);
}
cases.push(
 ['ambiguous across topics remains ambiguous even with restricted permissions',()=>{const r=suggest('Purchase orders and shipments',['read_shipment_lines']);assert.equal(r.ambiguous,true);assert.equal(r.options.length,1);assert.equal(r.options[0].id,'read_shipment_lines');}],
 ['restricted catalog operation not suggested',()=>assert.equal(suggest('Which supplier?', ['read_stock_position']).options.length,0)],
 ['unrecognized question does not invent an operation',()=>assert.equal(suggest('Hello there',all).options.length,0)],
 ['write-like commands suppress suggestions in both languages',()=>{for(const q of ['Create purchase order','Odobri narudžbenicu','Pošalji isporuku']){const r=suggest(q,all);assert.equal(r.writeLike,true);assert.equal(r.options.length,0);}}],
 ['quoted target preserved and not classified as an operation',()=>{const r=suggest('Current stock for "Purchase orders"',all);assert.equal(r.target,'Purchase orders');assert.equal(r.ambiguous,false);assert.equal(r.options[0].id,'read_stock_position');}],
 ['Croatian quoted target remains intact',()=>assert.equal(suggest('Koji dobavljač za „Ručnik“?',all).target,'Ručnik')],
 ['multiple quoted names never automatically chosen',()=>assert.equal(suggest('Stock transfers "A product" "B product"',all).target,'')],
 ['wildcard and overlong target not prefilled',()=>{assert.equal(suggest('Current stock "a%b"',all).target,'');assert.equal(suggest('Current stock "'+'a'.repeat(101)+'"',all).target,'');}]
);
const guide=mod.exports.guidedStockAgentLookup;
for(const [question,operation,term,route,kind,supplierFilter] of [
 ['Current stock for Fixture towels','read_stock_position','Fixture towels','positions?q=','position',false],
 ['Koliko imamo ručnika?','read_stock_position','ručnika','positions?q=','position',false],
 ['Stock movements for Fixture towels','read_stock_movements','Fixture towels','historical-positions?q=','position',false],
 ['Koje isporuke kasne? Dobavljač: Fixture supplier','read_shipment_lines','Fixture supplier','shipment-positions?q=','position',true],
 ['Purchase orders supplier : "Fixture supplier"','read_purchase_order_lines','Fixture supplier','purchase-order-products?q=','position',true],
 ['Što trebamo naručiti? proizvod: Ručnik','read_replenishment_need','Ručnik','positions?q=','position',false],
 ['Manjak cijelog skladišta: skladište: Centralno','read_warehouse_replenishment','Centralno','entities?kind=warehouse&q=','warehouse',false],
 ['Warehouse shortages in Central store','read_warehouse_replenishment','Central store','entities?kind=warehouse&q=','warehouse',false],
 ['Stock transfers for Fixture towels','read_stock_transfers','Fixture towels','positions?q=','position',false],
 ['Product catalog for Fixture towels','read_product_procurement_context','Fixture towels','entities?kind=product&q=','product',false],
 ['Katalog dobavljača: dobavljač: „Dobavljač A“','read_product_procurement_context','Dobavljač A','entities?kind=supplier&q=','supplier',false],
 ['Current stock for "product: Towel"','read_stock_position','product: Towel','positions?q=','position',false]
]) cases.push([`guided route ${question}`,()=>assert.equal(JSON.stringify(guide(question,operation)),JSON.stringify({term,route,kind,supplierFilter}))]);
for(const [question,operation] of [
 ['Current stock for Towels and Soap','read_stock_position'],
 ['Current stock for Towels in warehouse A','read_stock_position'],
 ['Current stock for "A" "B"','read_stock_position'],
 ['Current stock product: Towels warehouse: Central','read_stock_position'],
 ['Current stock product: %abc','read_stock_position'],
 ['Current stock for Towels 2026-12-10','read_stock_position'],
 ['Current stock supplier: Fixture supplier','read_stock_position'],
 ['Purchase orders warehouse: Central','read_purchase_order_lines'],
 ['Warehouse shortages product: Towels','read_warehouse_replenishment'],
 ['Current stock for Towels and shipments','read_stock_position'],
 ['Delete stock transfers for Towels','read_stock_transfers'],
 ['Current stock for Towels','read_stock_movements'],
 ['Current stock product: '+ 'x'.repeat(101),'read_stock_position'],
 ['Current stock for Towels from yesterday','read_stock_position']
]) cases.push([`guided declines ${question}`,()=>assert.equal(guide(question,operation),null)]);
const filter=mod.exports.suggestStockAgentFilters;
const plain=x=>JSON.parse(JSON.stringify(x));
const sh='read_shipment_lines',po='read_purchase_order_lines',mv='read_stock_movements',tx='read_stock_transfers';
for(const [operation,base,entries] of [
 [sh,'Shipments',[['pending','očekivane','pending'],['partial','djelomične','partial'],['received','zaprimljene','received'],['open','otvorene','open'],['overdue','zakašnjele','overdue'],['all','sve','all']]],
 [po,'Purchase orders',[['open','otvorene','open'],['draft','nacrt','draft'],['submitted','podnesene','submitted'],['approved','odobrene','approved'],['completed','završene','completed'],['cancelled','otkazane','cancelled'],['overdue','zakašnjele','overdue'],['all','sve','all']]],
 [tx,'Stock transfers',[['draft','nacrt','draft'],['executed','izvršeni','executed'],['cancelled','otkazani','cancelled'],['all','svi','all']]]
])for(const [en,hr,expected] of entries)cases.push(['filter maps '+operation+' '+expected+' in EN/HR',()=>{for(const term of [en,hr])assert.deepEqual(plain(filter(base+'; status: '+term,operation).filters),{status:expected});}]);
for(const [q,op,expected] of [
 ['Zakašnjele pošiljke',sh,{status:'overdue'}],
 ['Which deliveries are late?',sh,{status:'overdue'}],
 ['Koje isporuke kasne?',sh,{status:'overdue'}],
 ['Open purchase orders',po,{status:'open'}],
 ['Dolazni transferi zaliha',tx,{direction:'incoming'}],
 ['Outgoing stock transfers',tx,{direction:'outgoing'}],
 ['Stock transfers; smjer: izlazni; status: izvršeni',tx,{status:'executed',direction:'outgoing'}],
 ['Pošiljke; status: djelomične; referentni datum: 2026-12-10; od: 2026-12-01; do: 2026-12-10',sh,{status:'partial',asOf:'2026-12-10',from:'2026-12-01',through:'2026-12-10'}],
 ['Purchase orders; reference date: 2026-12-10; from: 2026-12-10; through: 2026-12-10',po,{asOf:'2026-12-10',from:'2026-12-10',through:'2026-12-10'}],
 ['Stock movements for Towels from 2026-12-01 to 2026-12-10',mv,{start:'2026-12-01',endExclusive:'2026-12-11'}],
 ['Povijest kretanja zaliha ručnika od 2024-02-29 do 2024-02-29',mv,{start:'2024-02-29',endExclusive:'2024-03-01'}],
 ['Stock transfers; from: 2026-12-31; through: 2026-12-31; direction: incoming',tx,{direction:'incoming',start:'2026-12-31',endExclusive:'2027-01-01'}],
 ['Stock movements; from: 2024-01-01; until exclusive: 2025-01-01',mv,{start:'2024-01-01',endExclusive:'2025-01-01'}],
 ['Shipments for "Late; pending"; status: received',sh,{status:'received'}]
])cases.push(['explicit filter '+q,()=>{const out=filter(q,op);assert.equal(out.kind,'suggested');assert.deepEqual(plain(out.filters),expected);}]);
for(const [q,op] of [
 ['Stock movements; from: 2026-02-29; through: 2026-03-01',mv],['Stock movements; from: 2026-02-30; through: 2026-03-01',mv],['Stock movements; from: 2026-12-01',mv],['Stock movements; from: 2026-12-10; through: 2026-12-01',mv],['Stock movements; from: 2024-01-01; through: 2025-01-01',mv],['Stock movements; from: 9999-12-31; through: 9999-12-31',mv],['Stock movements; from: 2026-12-01; until exclusive: 2026-12-01',mv],['Stock movements; from: 2026-12-01; through: 2026-12-10; until exclusive: 2026-12-11',mv],['Stock movements; status: received',mv],['Shipments; status: approved',sh],['Purchase orders; status: received',po],['Stock transfers; direction: both',tx],['Stock transfers; as of: 2026-12-10',tx],['Shipments; direction: outgoing',sh],['Shipments; status: pending; status: received',sh],['Late shipments; status: received',sh],['Shipments; as of: today',sh],['Shipments last month',sh],['Open purchase orders last month',po],['Stock movements from yesterday',mv],['Stock movements 2026-12-01',mv],['Shipments; status: pending; unknown: 2026-12-10',sh],['Shipments; from: 2026-12-10; through: 2026-12-01',sh],['Shipments for "unclosed; status: pending',sh],['Stock transfers; direction: incoming or outgoing',tx],['Stock movements; from: 2026-12-01; to: 2026-12-10; do: 2026-12-11',mv]
])cases.push(['manual clarification '+q,()=>assert.equal(filter(q,op).kind,'manual')]);
for(const [q,op] of [['Delete shipments; status: pending',sh],['Shipments and purchase orders; status: open',sh],['Shipments for "pending shipments"',sh],['Stock movements for "Towels from 2026-12-01 to 2026-12-10"',mv],['Current stock; status: pending','read_stock_position'],['Purchase orders; status: open',sh]])cases.push(['no filter '+q,()=>assert.equal(filter(q,op).kind,'none')]);
cases.push(['guided target excludes explicit interval',()=>assert.equal(guide('Stock movements for Fixture towels from 2026-12-01 to 2026-12-10',mv).term,'Fixture towels')]);
cases.push(['guided supplier target remains exact with status and reference date',()=>{const r=guide('Shipments supplier: Fixture supplier; status: overdue; as of: 2026-12-10',sh);assert.equal(r.term,'Fixture supplier');assert.equal(r.supplierFilter,true);}]);
cases.push(['quoted semicolon preserved in target',()=>assert.equal(guide('Shipments for "Late; pending"; status: received',sh).term,'Late; pending')]);
cases.push(['invalid filters are not included in guided target',()=>assert.equal(guide('Shipments supplier: Fixture supplier; status: unknown',sh),null)]);
const clarify=mod.exports.stockAgentClarification;
const supplierConstraint=mod.exports.explicitCommercialSupplier;
const clean={question:'Fixture',permitted:true,operationChoice:false,targetReady:true,stale:false,supplierRequired:false,supplierReady:false,filteredModeRequired:false,referenceRequired:false,referenceValid:false,rangeInvalid:false,commercialRangeInvalid:false,warehouseInvalid:false,filtersNeedReview:false,explicitScopeNeeded:false,explicitScopeAccepted:false};
cases.push(['complete draft has no outstanding clarification',()=>assert.deepEqual(plain(clarify(clean)),[])]);
for(const [changes,expected] of [
 [{question:' '},['question']],[{permitted:false},['permission']],[{operationChoice:true},['operation']],[{targetReady:false},['target']],[{stale:true},['target']],[{supplierRequired:true},['supplier']],[{supplierRequired:true,supplierReady:true},[]],[{referenceRequired:true},['reference']],[{referenceRequired:true,referenceValid:true},[]],[{rangeInvalid:true},['range']],[{commercialRangeInvalid:true},['range']],[{warehouseInvalid:true},['warehouse']],[{filtersNeedReview:true},['filters']],[{filteredModeRequired:true},['filters']],[{explicitScopeNeeded:true},['scope']],[{explicitScopeNeeded:true,explicitScopeAccepted:true},[]],
 [{targetReady:false,supplierRequired:true,referenceRequired:true,filtersNeedReview:true,explicitScopeNeeded:true},['target','filters','supplier','reference','scope']]
])cases.push(['clarification '+JSON.stringify(changes),()=>assert.deepEqual(plain(clarify({...clean,...changes})),expected)]);
for(const [q,op,expected] of [
 ['Shipments supplier: A; status: unknown',sh,true],['Pošiljke dobavljač: A prošli mjesec',sh,true],['Purchase orders supplier: A; as of: today',po,true],['Shipments for "supplier: A"',sh,false],['Stock movements supplier: A',mv,false],['Shipments for Towels',sh,false]
])cases.push(['supplier constraint '+q,()=>assert.equal(supplierConstraint(q,op),expected)]);
const follow=mod.exports.stockAgentFollowUpHint, followTarget=mod.exports.stockAgentFollowUpTarget;
for(const [q,op,expected] of [
 ['And current stock?', 'read_stock_position',true],['A sada?', 'read_stock_position',true],
 ['Stock movements for the same product',mv,true],['A kretanja zaliha za isti proizvod i lokaciju?',mv,true],
 ['Shipments; status: overdue; as of: 2026-12-10',sh,true],['Open purchase orders',po,true],
 ['Replenishment need for the same product','read_replenishment_need',true],
 ['Warehouse shortages for the same warehouse','read_warehouse_replenishment',true],
 ['Stock transfers; direction: outgoing',tx,true],['Product catalog for same product','read_product_procurement_context',true],
 ['Stock movements for Towels',mv,false],['Stock movements for "same product"',mv,false],
 ['Stock movements for the same product in another warehouse',mv,false],['Stock movements product: same product',mv,false],
 ['Shipments supplier: A; as of: 2026-12-10',sh,false],['Shipments and purchase orders',sh,false],
 ['Create purchase order',po,false],['Stock movements last month',mv,false],['Stock movements',sh,false],
 ['Current stock for same warehouse','read_stock_position',false],['Stock transfers; direction: unknown',tx,false],['And late shipments',sh,false],['And open purchase orders',po,false]
])cases.push(['follow-up grammar '+q+' '+op,()=>assert.equal(follow(q,op),expected)]);
const both={product_id:id,storage_location_id:other},productOnly={...both,storage_location_id:null},warehouseOnly={...both,product_id:null};
for(const [op,target,expected] of [
 ['read_stock_position',both,true],[mv,both,true],[sh,both,true],[tx,both,true],['read_replenishment_need',both,true],
 [po,both,false],[po,productOnly,true],[po,warehouseOnly,false],
 ['read_warehouse_replenishment',warehouseOnly,true],['read_warehouse_replenishment',both,false],
 ['read_product_procurement_context',both,true],['read_product_procurement_context',productOnly,true],
 ['read_stock_position',productOnly,false],[mv,warehouseOnly,false],[sh,undefined,false],
 [tx,{...both,product_id:'invalid'},false]
])cases.push(['follow-up exact shape '+op+' '+JSON.stringify(target),()=>assert.equal(followTarget(op,target),expected)]);
const relative=mod.exports.stockAgentRelativeRange, followClarify=mod.exports.stockAgentFollowUpClarification;
for(const [period,anchor,from,through,endExclusive] of [
 ['previous_month','2026-01-10','2025-12-01','2025-12-31','2026-01-01'],
 ['previous_month','2024-03-01','2024-02-01','2024-02-29','2024-03-01'],
 ['previous_month','2025-03-31','2025-02-01','2025-02-28','2025-03-01'],
 ['previous_week','2026-12-07','2026-11-30','2026-12-06','2026-12-07'],
 ['previous_week','2026-12-13','2026-11-30','2026-12-06','2026-12-07'],
 ['last_30_days','2026-12-10','2026-11-11','2026-12-10','2026-12-11'],
 ['last_7_days','2026-01-02','2025-12-27','2026-01-02','2026-01-03']
])cases.push(['relative '+period+' '+anchor,()=>assert.deepEqual(plain(relative(period,anchor)),{from,through,endExclusive})]);
for(const [period,anchor] of [['previous_month',''],['last_30_days','2025-02-29'],['last_7_days','9999-12-31'],['previous_month','1900-01-01'],['unknown','2026-12-10'],['last_7_days','today']])cases.push(['invalid relative '+period+' '+anchor,()=>assert.equal(relative(period,anchor),null)]);
for(const [q,op,expected] of [
 ['Stock movements for the same product last month',mv,{period:'previous_month'}],
 ['A kretanja zaliha za isti proizvod prošli mjesec?',mv,{period:'previous_month'}],
 ['Stock transfers for the same product last 30 days',tx,{period:'last_30_days'}],
 ['Transferi zaliha za isti proizvod zadnjih 7 dana',tx,{period:'last_7_days'}],
 ['Shipments for the same product; supplier: Fixture supplier',sh,{supplier:'Fixture supplier'}],
 ['Pošiljke za isti proizvod prošli tjedan; dobavljač: "Metro"',sh,{supplier:'Metro',period:'previous_week'}],
 ['Purchase orders for same product last 30 days; supplier: Metro',po,{supplier:'Metro',period:'last_30_days'}],
 ['Stock movements last month',mv,null],['Stock movements for another product last month',mv,null],
 ['Shipments for the same product; supplier: A; status: open',sh,null],['Shipments for the same product; supplier: A or B',sh,null],
 ['Stock transfers for same product; supplier: Metro',tx,null],['Shipments for same product last 365 days',sh,null],
 ['Create purchase order for same product last month',po,null],['Shipments for same product; supplier: "A; B"',sh,null],
 ['Shipments and purchase orders for same product last month',sh,null]
])cases.push(['relative/supplier follow-up '+q,()=>assert.deepEqual(plain(followClarify(q,op)),expected)]);
for(const [q,op] of [['Late shipments last month',sh],['Open purchase orders last 30 days',po],['Stock transfers zadnjih 30 dana',tx]])cases.push(['relative without exact clarification stays manual '+q,()=>assert.equal(filter(q,op).kind,'manual')]);
const compound=mod.exports.stockAgentCompoundCommercial;
for(const [q,op,term,supplier,expected] of [
 ['Shipments for Fixture towels; supplier: Metro; status: partial; as of: 2026-12-10; from: 2026-12-01; through: 2026-12-10',sh,'Fixture towels','Metro',{status:'partial',asOf:'2026-12-10',from:'2026-12-01',through:'2026-12-10'}],
 ['Pošiljke; proizvod: "Ručnici"; dobavljač: "Metro"; status: djelomične; referentni datum: 2026-12-10; od: 2026-12-01; do: 2026-12-10',sh,'Ručnici','Metro',{status:'partial',asOf:'2026-12-10',from:'2026-12-01',through:'2026-12-10'}],
 ['Approved purchase orders; product: "Fixture towels"; supplier: "A; B"; as of: 2026-12-10',po,'Fixture towels','A; B',{status:'approved',asOf:'2026-12-10'}],
 ['Purchase orders product: "Fixture towels"; supplier: Metro; status: overdue',po,'Fixture towels','Metro',{status:'overdue'}],
 ['Late shipments for "Fixture towels"; supplier: Metro; as of: 2026-12-10',sh,'Fixture towels','Metro',{status:'overdue',asOf:'2026-12-10'}],
 ['Shipments for "Late; pending"; supplier: "Metro"; status: received',sh,'Late; pending','Metro',{status:'received'}]
]){
 cases.push(['compound exact product lookup '+q,()=>{assert.equal(compound(q,op).supplier,supplier);const out=guide(q,op);assert.equal(out.term,term);assert.equal(out.supplierFilter,true);assert.equal(out.route,op===po?'purchase-order-products?q=':'shipment-positions?q=');}]);
 cases.push(['compound exact filters '+q,()=>{const out=filter(q,op);assert.equal(out.kind,'suggested');assert.deepEqual(plain(out.filters),expected);}]);
}
for(const [q,op] of [
 ['Shipments for Fixture towels; supplier: Metro; supplier: Other',sh],['Shipments; product: Fixture towels; product: Other towels; supplier: Metro',sh],['Shipments for Fixture towels; product: Other towels; supplier: Metro',sh],['Shipments for Fixture towels; supplier: Metro or Other',sh],['Shipments for Fixture towels; supplier: %Metro',sh],['Shipments for Fixture towels; supplier: "Metro',sh],['Shipments for Fixture towels; supplier: Metro; status: partial; status: received',sh],['Late shipments for Fixture towels; supplier: Metro; status: received',sh],['Shipments for Fixture towels; supplier: Metro; from: 2026-12-10; through: 2026-12-01',sh],['Purchase orders for Fixture towels; supplier: Metro; status: received',po],['Shipments for Fixture towels; supplier: Metro; as of: today',sh],['Shipments for Fixture towels; supplier: Metro; direction: outgoing',sh],['Shipments for Fixture towels; supplier: Metro; unknown: something',sh],['Shipments for Fixture towels; supplier: Metro; product: Other towels',sh]
])cases.push(['compound conflict remains manual '+q,()=>{assert.equal(filter(q,op).kind,'manual');assert.equal(guide(q,op),null);assert.equal(supplierConstraint(q,op),true);}]);
for(const [q,op,expected] of [
 ['Late shipments for the same product last month; supplier: Metro',sh,{supplier:'Metro',period:'previous_month',filters:{status:'overdue'}}],
 ['Pošiljke za isti proizvod zadnjih 7 dana; status: djelomične; dobavljač: Metro',sh,{supplier:'Metro',period:'last_7_days',filters:{status:'partial'}}],
 ['Purchase orders for same product last 30 days; supplier: Metro; status: approved',po,{supplier:'Metro',period:'last_30_days',filters:{status:'approved'}}],
 ['Stock transfers for the same product last week; direction: incoming; status: executed',tx,{period:'previous_week',filters:{status:'executed',direction:'incoming'}}],
 ['Shipments for the same product; supplier: Metro; status: received; as of: 2026-12-10',sh,{supplier:'Metro',filters:{status:'received',asOf:'2026-12-10'}}],
 ['Shipments for the same product last month; supplier: Metro; as of: 2026-12-10',sh,null],
 ['Late shipments for the same product last month; status: received; supplier: Metro',sh,null],
 ['Shipments for the same product last month; supplier: Metro; from: 2026-12-01',sh,null],
 ['Stock transfers for the same product last week; direction: incoming; direction: outgoing',tx,null],
 ['Stock transfers for the same product last week; supplier: Metro; direction: incoming',tx,null],
 ['Shipments for another product last month; supplier: Metro; status: pending',sh,null],
 ['Shipments for the same product last month; supplier: Metro; supplier: Other',sh,null]
])cases.push(['compound follow-up '+q,()=>assert.deepEqual(plain(followClarify(q,op)),expected)]);
cases.push(['compound two names without filters keeps exact product hint',()=>{const q='Shipments for Fixture towels; supplier: Metro';assert.equal(guide(q,sh).term,'Fixture towels');assert.equal(guide(q,sh).supplierFilter,true);assert.equal(filter(q,sh).kind,'none');}]);
cases.push(['compound unauthorized or mixed intent does not offer a target',()=>{for(const q of ['Create shipments for Fixture towels; supplier: Metro; status: partial','Shipments and purchase orders for Fixture towels; supplier: Metro; status: partial']){assert.equal(guide(q,sh),null);assert.equal(compound(q,sh),null);}}]);
for(const [q,allowed,recognized,unavailable,write] of [
 ['Shipments',['read_stock_position'],true,true,false],
 ['Pošiljke',['read_stock_position'],true,true,false],
 ['Shipments and purchase orders',['read_shipment_lines'],true,true,false],
 ['Shipments and purchase orders',all,true,false,false],
 ['Current stock for "Purchase orders"',['read_stock_position'],true,false,false],
 ['Create purchase order',all,false,false,true],
 ['Obriši proizvod',all,false,false,true],
 ['Tell me more about it',all,false,false,false]
])cases.push(['clarification classification '+q,()=>{const r=suggest(q,allowed);assert.equal(r.recognized,recognized);assert.equal(r.unavailableTopic,unavailable);assert.equal(r.writeLike,write);assert.ok(r.options.every(o=>allowed.includes(o.id)));}]);
for(const [changes,expected] of [
 [{writeLike:true},['readOnly']],[{unavailableTopic:true},['permission']],
 [{singleTopicChosen:false},['singleTopic']],
 [{writeLike:true,unavailableTopic:true,singleTopicChosen:false,targetReady:false,explicitScopeNeeded:true},['readOnly','permission','singleTopic','target','scope']],
 [{singleTopicChosen:true},[]]
])cases.push(['workflow gates '+JSON.stringify(changes),()=>assert.deepEqual(plain(clarify({...clean,...changes})),expected)]);
const newPeriod=mod.exports.stockAgentNewTargetPeriod;
const exactTarget=mod.exports.stockAgentExactReadTarget;
for(const [q,op,term,period] of [
 ['Stock movements for Fixture towels last month',mv,'Fixture towels','previous_month'],
 ['Stock transfers for Fixture towels last 7 days; direction: incoming; status: executed',tx,'Fixture towels','last_7_days'],
 ['Shipments; product: "Fixture towels"; supplier: Metro; period: last 30 days; status: partial',sh,'Fixture towels','last_30_days'],
 ['Purchase orders for Fixture towels last week; status: approved',po,'Fixture towels','previous_week'],
 ['Povijest kretanja zaliha ručnika prošli mjesec',mv,'ručnika','previous_month'],
])cases.push(['fresh relative '+q,()=>{const r=newPeriod(q,op);assert.equal(r?.lookup.term,term);assert.equal(r?.period,period);}]);
for(const [q,op] of [
 ['Stock movements last month',mv],['Stock movements for the same product last month',mv],
 ['Stock movements for "Last month"',mv],['Stock movements for Fixture towels last month; from: 2026-01-01',mv],
 ['Stock transfers for Fixture towels last week; period: last month',tx],
 ['Shipments; product: Towels; supplier: Metro; period: last 30 days; status: pending; status: received',sh],
 ['Purchase orders and shipments for Fixture towels last month',po],
 ['Create purchase order for Fixture towels last month',po],
 ['Stock movements for Fixture towels last 90 days',mv]
])cases.push(['fresh relative rejects '+q,()=>assert.equal(newPeriod(q,op),null)]);
for(const op of all)cases.push(['fresh target shapes '+op,()=>{
 const po=op==='read_purchase_order_lines',wh=op==='read_warehouse_replenishment',cat=op==='read_product_procurement_context';
 assert.equal(exactTarget(op,{product_id:id,storage_location_id:other}),!po);
 assert.equal(exactTarget(op,{product_id:id,storage_location_id:null}),po||cat);
 assert.equal(exactTarget(op,{product_id:null,storage_location_id:other}),wh);
 assert.equal(exactTarget(op,{product_id:'invalid',storage_location_id:other}),false);
 assert.equal(exactTarget(op,{product_id:id,storage_location_id:'invalid'}),false);
 assert.equal(exactTarget(op,undefined),false);
}]);
const natural=mod.exports.naturalStockAgentPlan, exact=mod.exports.naturalExactCandidates;
for(const q of ['Koji proizvodi trenutno imaju zalihe ispod minimalne količine?','Koji su proizvodi ispod minimuma?','Which products are below the minimum stock level?'])cases.push(['02BD local shortage '+q,()=>assert.equal(natural(q,all).kind,'shortages')]);
for(const [q,operation,route] of [
 ['Koliko imam na zalihi proizvoda Fixture towels?', 'read_stock_position','positions?q='],
 ['How many Fixture towels are in stock?', 'read_stock_position','positions?q='],
 ['Stock movements for Fixture towels','read_stock_movements','historical-positions?q='],
 ['Kretanja zaliha za Fixture towels','read_stock_movements','historical-positions?q='],
 ['Shipments for Fixture towels','read_shipment_lines','shipment-positions?q='],
 ['Purchase orders for Fixture towels; as of: 2026-12-12','read_purchase_order_lines','purchase-order-products?q='],
 ['Replenishment need for Fixture towels','read_replenishment_need','positions?q='],
 ['Warehouse shortages in Fixture store','read_warehouse_replenishment','entities?kind=warehouse&q='],
 ['Stock transfers for Fixture towels','read_stock_transfers','positions?q='],
 ['Product catalog for Fixture towels','read_product_procurement_context','entities?kind=product&q=']
])cases.push(['02BD automatic operation/lookup '+q,()=>{const p=natural(q,all);assert.equal(p.kind,'lookup');assert.equal(p.operation,operation);assert.equal(p.lookup.route,route);assert.equal(p.lookup.term,operation==='read_warehouse_replenishment'?'Fixture store':'Fixture towels');}]);
cases.push(['02BD exact requested warehouse retained',()=>{const p=natural('Koliko imam na zalihi proizvoda Fixture towels u skladištu Fixture store?',all);assert.equal(p.kind,'lookup');assert.equal(p.locationTerm,'Fixture store');assert.equal(p.lookup.term,'Fixture towels');}]);
for(const q of ['Koji proizvodi trenutno imaju zalihe ispod minimalne količine u skladištu A?','How many Fixture towels yesterday?','How many Fixture towels and Soap?','Current stock for "Fixture towels" yesterday','Current stock for "Fixture towels" at Unknown warehouse','Shipments and purchase orders for Fixture towels','Stock movements for Fixture towels last month'])cases.push(['02BD no silent scope widening '+q,()=>assert.equal(natural(q,all).kind,'clarify')]);
cases.push(['02BD write and unavailable read blocked',()=>{assert.equal(natural('Create purchase order for Fixture towels',all).kind,'blocked');assert.equal(natural('Stock movements for Fixture towels',['read_stock_position']).kind,'blocked');assert.equal(natural('Koji su proizvodi ispod minimuma?',[]).kind,'blocked');}]);
cases.push(['02BD no partial/truncated auto-match or wrong warehouse',()=>{const rows=[{product_name:'Fixture towels',storage_location_name:'Fixture store'},{product_name:'Fixture towels',storage_location_name:'Second store'},{product_name:'Fixture towels extra',storage_location_name:'Fixture store'}];assert.equal(exact(rows,'Fixture towels','position',false).length,2);assert.equal(exact(rows,'Fixture towels','position',false,'Fixture store').length,1);assert.equal(exact(rows,'Fixture towels','position',false,'Unknown store').length,0);assert.equal(exact(rows,'Fixture','position',false).length,0);assert.equal(exact(rows,'Fixture towels','position',true).length,0);}]);
cases.push(['02BE combined replenishment keeps exact product and warehouse in both languages',()=>{for(const q of ['Replenishment need for Fixture towels in warehouse Fixture store','Potreba za nabavom proizvoda Fixture towels u skladištu Fixture store']){const p=natural(q,all);assert.equal(p.kind,'lookup');assert.equal(p.operation,'read_replenishment_need');assert.equal(p.lookup.term,'Fixture towels');assert.equal(p.locationTerm,'Fixture store');}}]);
cases.push(['02BE combined read never silently discards denied permissions or extra target',()=>{assert.equal(natural('Replenishment need for Fixture towels in warehouse Fixture store',['read_stock_position']).kind,'blocked');assert.equal(natural('Replenishment need for Fixture towels in warehouse Fixture store and Other store',all).kind,'clarify');assert.equal(natural('Replenishment need for Fixture towels in warehouse Fixture store from yesterday',all).kind,'clarify');}]);
const naturalFollow=mod.exports.naturalFollowUpPlan;
const anchor={product:'Fixture towels',location:'Fixture store'};
for(const q of ['A koliko ih je raspoloživo?','And how many are reserved?','Koliko ih imamo na zalihi?'])cases.push(['02BF same-scope fresh stock follow-up '+q,()=>{const p=naturalFollow(q,all,anchor);assert.equal(p.kind,'lookup');assert.equal(p.operation,'read_stock_position');assert.equal(p.lookup.term,anchor.product);assert.equal(p.locationTerm,anchor.location);}]);
for(const q of ['A što stiže?','Trebamo li ga naručiti?','Do we need to order more?'])cases.push(['02BF same-scope fresh related replenishment '+q,()=>{const p=naturalFollow(q,all,anchor);assert.equal(p.kind,'lookup');assert.equal(p.operation,'read_replenishment_need');assert.equal(p.locationTerm,anchor.location);}]);
cases.push(['02BF only explicit all-location follow-up widens previous location',()=>{const p=naturalFollow('A što stiže na svim lokacijama?',all,anchor);assert.equal(p.kind,'lookup');assert.equal(p.locationTerm,undefined);assert.equal(p.lookup.term,anchor.product);assert.equal(naturalFollow('A što stiže?',all,{product:anchor.product}).locationTerm,undefined);}]);
cases.push(['02BF orphan, missing permission and unrelated or filtered question do not inherit',()=>{assert.equal(naturalFollow('A što stiže?',all,null).kind,'clarify');assert.equal(naturalFollow('A što stiže?',['read_stock_position'],anchor).kind,'blocked');for(const q of ['A što stiže sutra?','A što stiže od dobavljača X?','Naruči još 5','And how many are reserved for Soap?'])assert.equal(naturalFollow(q,all,anchor),null);}]);
for(const q of ['Stock and replenishment for Fixture towels','Zaliha i potreba za nabavom proizvoda Fixture towels','Trebamo li nabaviti još proizvoda Fixture towels?','Do we need to order more Fixture towels?','Stock and replenishment for Fixture towels in warehouse Fixture store'])cases.push(['02BF compound read '+q,()=>{const p=natural(q,all);assert.equal(p.kind,'lookup');assert.equal(p.operation,'read_replenishment_need');assert.equal(p.lookup.term,'Fixture towels');if(q.includes('warehouse'))assert.equal(p.locationTerm,'Fixture store');}]);
cases.push(['02BF compound requires purchase permission and preserves unsupported constraints',()=>{assert.equal(natural('Stock and replenishment for Fixture towels',['read_stock_position']).kind,'blocked');assert.equal(natural('Stock and replenishment for Fixture towels in warehouse Fixture store from yesterday',all).kind,'clarify');}]);
const report=mod.exports.naturalOperationalPlan;
for(const [q,operation,product,location] of [
 ['Kretanja zaliha za Fixture towels','read_stock_movements','Fixture towels',undefined],
 ['Isporuke za Fixture towels u skladištu Fixture store','read_shipment_lines','Fixture towels','Fixture store'],
 ['Narudžbenice za Fixture towels','read_purchase_order_lines','Fixture towels',undefined],
 ['Transferi za Fixture towels u skladištu Fixture store','read_stock_transfers','Fixture towels','Fixture store'],
 ['Tko dobavlja Fixture towels?','read_product_procurement_context','Fixture towels',undefined],
 ['Manjak u skladištu Fixture store','read_warehouse_replenishment',undefined,'Fixture store'],
 ['Dobavljači i narudžbenice za Fixture towels','catalog_and_orders','Fixture towels',undefined],
 ['Suppliers and purchase orders for Fixture towels','catalog_and_orders','Fixture towels',undefined]
])cases.push(['02BG exact operational grammar '+q,()=>{const p=report(q,all,null);assert.equal(p.kind,'report');assert.equal(p.operation,operation);assert.equal(p.product,product);assert.equal(p.location,location);}]);
cases.push(['02BG compound requires both permissions',()=>{for(const allowed of [all.filter(x=>x!=='read_purchase_order_lines'),all.filter(x=>x!=='read_product_procurement_context')])assert.equal(report('Suppliers and purchase orders for Fixture towels',allowed,null).kind,'blocked');}]);
cases.push(['02BG date and unsupported target modifiers never reduced to unfiltered read',()=>{for(const q of ['Purchase orders for Fixture towels; as of: 2026-12-12','Shipments for Fixture towels and Soap','Suppliers and purchase orders for Fixture towels in warehouse Fixture store','Transferi za Fixture towels jučer','Create purchase order for Fixture towels'])assert.equal(report(q,all,null),null,q);}]);
cases.push(['02BG short related follow-ups preserve prior location unless organization is explicit',()=>{assert.equal(report('A isporuke?',all,anchor).location,anchor.location);assert.equal(report('A transferi?',all,anchor).location,anchor.location);assert.equal(report('A dobavljači?',all,anchor).kind,'clarify');assert.equal(report('A narudžbenice na razini organizacije?',all,anchor).location,undefined);assert.equal(report('And suppliers?',all,null).kind,'clarify');}]);
const bh=mod.exports.naturalProcurementPlan;
const bhQuestion='Što stiže za ručnike do kraja tjedna, koje su narudžbenice još otvorene i trebamo li još naručiti?';
const bhAnchor={product:'ručnike',procurement:{from:'2026-12-12',through:'2026-12-13'}};
cases.push(['02BH exact requested Croatian combined procurement question',()=>{const p=bh(bhQuestion,all,null);assert.equal(p.kind,'read');assert.equal(p.query.product,'ručnike');assert.equal(p.query.period,'week_end');assert.equal(p.query.location,undefined);}]);
cases.push(['02BH location-only Croatian follow-up preserves product and fixed calendar dates',()=>{const p=bh('A u glavnom skladištu?',all,bhAnchor);assert.equal(p.kind,'read');assert.equal(p.query.product,'ručnike');assert.equal(p.query.location,'glavnom skladištu');assert.equal(p.query.period,'fixed');assert.equal(p.query.from,'2026-12-12');assert.equal(p.query.through,'2026-12-13');}]);
cases.push(['02BH explicit all warehouses keeps period and removes only location',()=>{const p=bh('A u svim skladištima?',all,{...bhAnchor,location:'glavno skladište'});assert.equal(p.kind,'read');assert.equal(p.query.location,undefined);assert.equal(p.query.through,'2026-12-13');}]);
cases.push(['02BH English and explicit date/warehouse plus month and next week',()=>{for(const [q,period,through] of [['What is coming for Fixture towels in warehouse Fixture store by 2026-12-20, which purchase orders are still open and do we need to order more?','through_date','2026-12-20'],[bhQuestion.replace('do kraja tjedna','do kraja mjeseca'),'month_end',undefined],[bhQuestion.replace('do kraja tjedna','sljedeći tjedan'),'next_week',undefined]]){const p=bh(q,all,null);assert.equal(p.kind,'read');assert.equal(p.query.period,period);assert.equal(p.query.through,through);if(through)assert.equal(p.query.location,'Fixture store');}}]);
cases.push(['02BH incomplete or unsupported qualifiers do not silently drop requested constraint',()=>{for(const q of [bhQuestion.replace('ručnike','ručnike i sapun'),bhQuestion.replace('do kraja tjedna','do kraja tjedna od dobavljača X'),bhQuestion.replace('još otvorene','samo odobrene'),bhQuestion+' samo dobavljač X'])assert.equal(bh(q,all,null).kind,'clarify');assert.equal(bh('A u glavnom skladištu?',all,null),null);}]);
cases.push(['02BH permission sets required for compound and follow-up',()=>{for(const op of ['read_replenishment_need','read_shipment_lines','read_purchase_order_lines']){const denied=all.filter(x=>x!==op);assert.equal(bh(bhQuestion,denied,null).kind,'blocked');assert.equal(bh('A u glavnom skladištu?',denied,bhAnchor).kind,'blocked');}}]);
cases.push(['02BH product clarification preserves location and date range',()=>{const p=bh('proizvod Ručnici',all,{...bhAnchor,location:'Glavno skladište',procurement:{...bhAnchor.procurement,pending:'product'}});assert.equal(p.kind,'read');assert.equal(p.query.product,'Ručnici');assert.equal(p.query.location,'Glavno skladište');assert.equal(p.query.from,'2026-12-12');}]);
cases.push(['02BH period-only follow-up retains product and location',()=>{const p=bh('A sljedeći tjedan?',all,{...bhAnchor,location:'Glavno skladište'});assert.equal(p.kind,'read');assert.equal(p.query.product,'ručnike');assert.equal(p.query.location,'Glavno skladište');assert.equal(p.query.period,'next_week');assert.equal(p.query.from,undefined);assert.equal(p.query.through,undefined);}]);
const biQ='Kretanja zaliha i transferi za ručnike u skladištu Glavno prošli tjedan';
const biAnchor={product:'ručnike',location:'Glavno',history:{operation:'movement_and_transfers',filter:{period:'fixed',start_date:'2026-11-30',end_date_exclusive:'2026-12-07'}}};
cases.push(['02BI combined HR and English date grammar, exact warehouse',()=>{let p=report(biQ,all,null);assert.equal(p.kind,'report');assert.equal(p.operation,'movement_and_transfers');assert.equal(p.product,'ručnike');assert.equal(p.location,'Glavno');assert.equal(p.history.period,'previous_week');p=report('Stock movements and transfers for Fixture towels in warehouse Fixture store from 2026-12-01 to 2026-12-10',all,null);assert.deepEqual(JSON.parse(JSON.stringify(p.history)),{period:'fixed',start_date:'2026-12-01',end_date_exclusive:'2026-12-11'});}]);
cases.push(['02BI same product and fixed period across warehouse clarification',()=>{const p=report('A u drugom skladištu?',all,biAnchor);assert.equal(p.kind,'report');assert.equal(p.product,'ručnike');assert.equal(p.location,'drugom skladištu');assert.deepEqual(JSON.parse(JSON.stringify(p.history)),biAnchor.history.filter);}]);
cases.push(['02BI transfer-only refinement preserves scope and period',()=>{const p=report('A samo izvršeni dolazni transferi?',all,biAnchor);assert.equal(p.operation,'read_stock_transfers');assert.deepEqual(JSON.parse(JSON.stringify(p.history)),{...biAnchor.history.filter,status:'executed',direction:'incoming'});assert.equal(p.location,'Glavno');const next=report('A prošli mjesec?',all,{...biAnchor,history:{operation:p.operation,filter:p.history}});assert.deepEqual(JSON.parse(JSON.stringify(next.history)),{period:'previous_month',direction:'incoming',status:'executed'});}]);
cases.push(['02BI combined permission and unsupported filters fail closed',()=>{for(const op of ['read_stock_movements','read_stock_transfers'])assert.equal(report(biQ,all.filter(x=>x!==op),null).kind,'blocked');for(const q of [biQ+' od dobavljača X',biQ.replace('ručnike','ručnike i sapun'),biQ.replace('prošli tjedan','od 2026-02-30 do 2026-03-01')])assert.equal(report(q,all,null).kind,'clarify');}]);
cases.push(['02BI direct dated ledger and filtered transfer questions',()=>{let p=report('Stock movements for Fixture towels from 2026-12-01 to 2026-12-10',all,null);assert.equal(p.operation,'read_stock_movements');assert.equal(p.history.end_date_exclusive,'2026-12-11');p=report('Izvršeni dolazni transferi za ručnike u skladištu Glavno prošli tjedan',all,null);assert.equal(p.operation,'read_stock_transfers');assert.equal(p.history.status,'executed');assert.equal(p.history.direction,'incoming');p=report('A samo odlazni transferi?',all,{...biAnchor,history:{operation:'read_stock_transfers',filter:{...biAnchor.history.filter,status:'executed',direction:'incoming'}}});assert.equal(p.history.status,'executed');assert.equal(p.history.direction,'outgoing');}]);
const bjQ='Dobavljači, narudžbenice i primitci za ručnike od dobavljača Tekstil od 2026-12-01 do 2026-12-31 samo otvorene narudžbenice';
const bjAnchor={product:'ručnike',commercial:{filter:{commercial_status:'open',commercial_period:'fixed',from_date:'2026-12-01',through_date:'2026-12-31',supplier:'Tekstil'}}};
const bkQ='Stanje, kretanja, transferi i isporuke za ručnike u skladištu Glavno prošli tjedan';
cases.push(['02BK complete four-source report, warehouse and period',()=>{const p=report(bkQ,all,null);assert.equal(p.kind,'report');assert.equal(p.operation,'stock_activity');assert.equal(p.product,'ručnike');assert.equal(p.location,'Glavno');assert.equal(p.history.period,'previous_week');}]);
cases.push(['02BK warehouse/period refinement and return from transfer only',()=>{const anchor={...biAnchor,history:{...biAnchor.history,operation:'stock_activity'}};let p=report('A u skladištu Drugo?',all,anchor);assert.equal(p.operation,'stock_activity');assert.equal(p.location,'Drugo');assert.deepEqual(JSON.parse(JSON.stringify(p.history)),anchor.history.filter);p=report('A prošli mjesec?',all,anchor);assert.equal(p.history.period,'previous_month');p=report('A stanje i aktivnost zaliha?',all,{...anchor,history:{operation:'read_stock_transfers',filter:{...anchor.history.filter,status:'executed',direction:'incoming'}}});assert.equal(p.operation,'stock_activity');assert.deepEqual(JSON.parse(JSON.stringify(p.history)),anchor.history.filter);}]);
cases.push(['02BK all permissions and unsupported historical scope blocked',()=>{for(const op of ['read_stock_position','read_stock_movements','read_stock_transfers','read_shipment_lines'])assert.equal(report(bkQ,all.filter(x=>x!==op),null).kind,'blocked');assert.equal(report(bkQ+' samo otvorene',all,null).kind,'clarify');assert.equal(report(bkQ.replace('prošli tjedan','od 2026-02-30 do 2026-03-01'),all,null).kind,'clarify');}]);
cases.push(['02BJ HR combined commercial question exact supplier/status/period',()=>{const p=report(bjQ,all,null);assert.equal(p.kind,'report');assert.equal(p.operation,'catalog_and_orders');assert.equal(p.product,'ručnike');assert.deepEqual(JSON.parse(JSON.stringify(p.commercial)),bjAnchor.commercial.filter);}]);
cases.push(['02BJ supplier/status follow-up preserves fixed period and product',()=>{let p=report('A samo od dobavljača Drugi?',all,bjAnchor);assert.equal(p.product,'ručnike');assert.deepEqual(JSON.parse(JSON.stringify(p.commercial)),{...bjAnchor.commercial.filter,supplier:'Drugi'});p=report('A samo odobrene narudžbenice?',all,bjAnchor);assert.deepEqual(JSON.parse(JSON.stringify(p.commercial)),{...bjAnchor.commercial.filter,commercial_status:'approved'});}]);
cases.push(['02BJ period change removes old dates and retains status/supplier',()=>{const p=report('A prošli mjesec?',all,bjAnchor);assert.deepEqual(JSON.parse(JSON.stringify(p.commercial)),{commercial_status:'open',commercial_period:'previous_month',supplier:'Tekstil'});}]);
cases.push(['02BJ both permission sets and warehouse/invalid date constraints',()=>{for(const op of ['read_product_procurement_context','read_purchase_order_lines'])assert.equal(report(bjQ,all.filter(x=>x!==op),null).kind,'blocked');assert.equal(report('A u skladištu Glavno?',all,bjAnchor).kind,'clarify');assert.equal(report(bjQ.replace('2026-12-01','2026-02-30'),all,null).kind,'clarify');}]);
const blCommercial='A samo otvorene narudžbenice i primitci na razini organizacije u istom razdoblju?';
const blActivity='A stanje i aktivnost zaliha u skladištu Glavno u istom razdoblju?';
cases.push(['02BL history to explicit organization-wide commercial topic preserves resolved calendar dates, not transfer filters',()=>{const p=report(blCommercial,all,{...biAnchor,history:{operation:'read_stock_transfers',filter:{...biAnchor.history.filter,status:'executed',direction:'incoming'}}});assert.equal(p.kind,'report');assert.equal(p.product,'ručnike');assert.equal(p.location,undefined);assert.deepEqual(JSON.parse(JSON.stringify(p.commercial)),{commercial_status:'open',commercial_period:'fixed',from_date:'2026-11-30',through_date:'2026-12-06'});}]);
cases.push(['02BL commercial to explicit warehouse activity retains interval, not supplier/order status',()=>{const p=report(blActivity,all,bjAnchor);assert.equal(p.kind,'report');assert.equal(p.operation,'stock_activity');assert.equal(p.location,'Glavno');assert.equal(p.product,'ručnike');assert.deepEqual(JSON.parse(JSON.stringify(p.history)),{period:'fixed',start_date:'2026-12-01',end_date_exclusive:'2027-01-01'});}]);
cases.push(['02BL dated procurement to organization scope and warehouse movement same period',()=>{const anchor={product:'ručnike',location:'Glavno',procurement:{from:'2026-12-12',through:'2026-12-13'}};let p=report(blCommercial,all,anchor);assert.equal(p.commercial.from_date,'2026-12-12');assert.equal(p.commercial.through_date,'2026-12-13');p=report('A kretanja zaliha u istom razdoblju?',all,anchor);assert.equal(p.history.end_date_exclusive,'2026-12-14');assert.equal(p.location,'Glavno');}]);
cases.push(['02BL cross-topic missing scope, unresolved context, unsupported dates/filters cannot silently broaden',()=>{for(const [q,a] of [[blCommercial,null],[blCommercial,{...biAnchor,history:{...biAnchor.history,pending:true}}],[blCommercial,{product:'ručnike',procurement:{from:'2026-12-12',through:'2026-12-13',pending:'product'}}],['A narudžbenice i primitci u istom razdoblju?',biAnchor],['A stanje i aktivnost zaliha u istom razdoblju?',bjAnchor],['A kretanja zaliha od dobavljača Tekstil u istom razdoblju?',bjAnchor],[blActivity,{...bjAnchor,commercial:{filter:{commercial_status:'all',commercial_period:'all'}}}]])assert.equal(report(q,all,a).kind,'clarify');}]);
cases.push(['02BL cross-topic required permissions checked for each target, no inherited permission',()=>{for(const op of ['read_product_procurement_context','read_purchase_order_lines'])assert.equal(report(blCommercial,all.filter(x=>x!==op),biAnchor).kind,'blocked');for(const op of ['read_stock_position','read_stock_movements','read_stock_transfers','read_shipment_lines'])assert.equal(report(blActivity,all.filter(x=>x!==op),bjAnchor).kind,'blocked');}]);
cases.push(['02BL English cross-topic same period with explicit date semantics and warehouse',()=>{const p=report('And stock movements in warehouse Fixture store for the same period?',all,bjAnchor);assert.equal(p.operation,'read_stock_movements');assert.equal(p.location,'Fixture store');assert.equal(p.history.end_date_exclusive,'2027-01-01');}]);
cases.push(['02BL impossible explicit procurement calendar dates fail before read',()=>{assert.equal(bh(bhQuestion.replace('do kraja tjedna','do 2026-02-30'),all,null).kind,'clarify');assert.equal(bh('A do 2026-13-01?',all,bhAnchor).kind,'clarify');}]);
const bmRange='What is coming for Fixture towels in warehouse Fixture store from 2026-12-12 to 2026-12-13, which purchase orders are still open and do we need to order more?';
const bmBridge='And procurement overview in warehouse Fixture store for the same period, for all open orders from all suppliers?';
const bmAll='A pregled nabave na svim lokacijama u istom razdoblju, za sve otvorene narudžbenice svih dobavljača?';
cases.push(['02BM direct inclusive fixed procurement range in Croatian and English',()=>{for(const q of [bmRange,bhQuestion.replace('do kraja tjedna','od 2026-12-12 do 2026-12-13')]){const p=bh(q,all,null);assert.equal(p.kind,'read');assert.equal(p.query.period,'fixed');assert.equal(p.query.from,'2026-12-12');assert.equal(p.query.through,'2026-12-13');}}]);
cases.push(['02BM explicit product and interval refinements keep all other procurement scope',()=>{const anchor={...bhAnchor,location:'Glavno skladište'};let p=bh('A od 2026-12-14 do 2026-12-20?',all,anchor);assert.equal(p.kind,'read');assert.deepEqual(JSON.parse(JSON.stringify(p.query)),{product:'ručnike',location:'Glavno skladište',period:'fixed',from:'2026-12-14',through:'2026-12-20'});p=bh('proizvod Sapun',all,anchor);assert.equal(p.kind,'read');assert.equal(p.query.product,'Sapun');assert.equal(p.query.location,'Glavno skladište');assert.equal(p.query.through,'2026-12-13');}]);
cases.push(['02BM invalid reversed impossible and over-limit ranges clarify before API',()=>{for(const q of ['od 2026-12-20 do 2026-12-14','od 2026-02-30 do 2026-03-01','od 2026-01-01 do 2027-01-10']){assert.equal(bh(bhQuestion.replace('do kraja tjedna',q),all,null).kind,'clarify');assert.equal(bh(q,all,bhAnchor).kind,'clarify');}}]);
cases.push(['02BM transition from historical/commercial report explicitly changes scope to arrivals and all open orders',()=>{let p=bh(bmBridge,all,biAnchor);assert.equal(p.kind,'read');assert.equal(p.query.from,'2026-11-30');assert.equal(p.query.through,'2026-12-06');assert.equal(p.query.location,'Fixture store');p=bh(bmAll,all,bjAnchor);assert.equal(p.kind,'read');assert.deepEqual(JSON.parse(JSON.stringify(p.query)),{product:'ručnike',period:'fixed',from:'2026-12-01',through:'2026-12-31'});}]);
cases.push(['02BM no silent supplier/status/warehouse expansion, unresolved or unavailable context cannot bridge',()=>{for(const [q,a] of [[bmBridge,null],[bmBridge,{...bjAnchor,commercial:{...bjAnchor.commercial,pending:true}}],[bmBridge,{...biAnchor,history:{...biAnchor.history,pending:true}}],[bmBridge.replace('for all open orders from all suppliers','for supplier Fixture supplier'),bjAnchor],[bmBridge.replace('in warehouse Fixture store ',''),bjAnchor],[bmBridge+' only approved',bjAnchor]])assert.equal(bh(q,all,a).kind,'clarify');}]);
cases.push(['02BM all destination permissions required for transition and explicit date range',()=>{for(const op of ['read_replenishment_need','read_shipment_lines','read_purchase_order_lines']){const denied=all.filter(x=>x!==op);assert.equal(bh(bmBridge,denied,bjAnchor).kind,'blocked');assert.equal(bh(bmRange,denied,null).kind,'blocked');}}]);
cases.push(['02BM short procurement topic change reuses resolved warehouse, never assumes unresolved scope',()=>{const q='A pregled nabave u istom razdoblju?';const p=bh(q,all,biAnchor);assert.equal(p.kind,'read');assert.equal(p.query.location,biAnchor.location);assert.equal(p.query.from,'2026-11-30');assert.equal(bh(q,all,{...biAnchor,history:{...biAnchor.history,scopeUnresolved:true}}).kind,'clarify');assert.equal(bh(q,all,bjAnchor).kind,'clarify');const a=bh('A pregled nabave na svim lokacijama u istom razdoblju?',all,{...bjAnchor,commercial:{filter:{...bjAnchor.commercial.filter,supplier:undefined,commercial_status:'open'}}});assert.equal(a.kind,'read');assert.equal(a.query.location,undefined);}]);

const bnReply=mod.exports.naturalOperationalReply;
cases.push(['02BO shipment-only filtered workflow uses original shipment permission, exact names and dates',()=>{const p=report('Open shipments for Fixture towels in warehouse Fixture store from supplier Fixture supplier from 2026-12-01 to 2026-12-31',['read_shipment_lines'],null);assert.equal(p.kind,'report');assert.equal(p.operation,'read_shipment_lines');assert.equal(p.location,'Fixture store');assert.equal(p.commercial.supplier,'Fixture supplier');assert.equal(p.commercial.commercial_status,'open');assert.equal(p.commercial.from_date,'2026-12-01');assert.equal(report('Open shipments for Fixture towels from 2026-02-30 to 2026-03-01',all,null).kind,'clarify');assert.equal(report('Open shipments for Fixture towels from 2026-12-01 to 2026-12-31',[],null).kind,'blocked');}]);
cases.push(['02BO shipment refinements keep all remaining filters; pending scope cannot leak to unrelated fallback',()=>{const a={product:'Fixture towels',location:'Fixture store',shipment:{filter:{commercial_status:'open',commercial_period:'fixed',from_date:'2026-12-01',through_date:'2026-12-31',supplier:'Tekstil'}}};for(const [q,k,v] of [['A samo primljene isporuke?','commercial_status','received'],['A od dobavljača Drugi?','supplier','Drugi'],['A od 2026-12-12 do 2026-12-20?','from_date','2026-12-12']]){const p=report(q,all,a);assert.equal(p.kind,'report');assert.equal(p.commercial[k],v);assert.equal(p.location,'Fixture store');assert.equal(p.product,'Fixture towels');}const p=report('A u skladištu Drugo?',all,a);assert.equal(p.location,'Drugo');assert.deepEqual(p.commercial,a.shipment.filter);assert.equal(bh('A pregled nabave u istom razdoblju?',all,a).kind,'clarify');}]);
cases.push(['02BO dated history to shipments preserves dates and location; no silent expansion of unresolved scope',()=>{const p=report('A isporuke u istom razdoblju?',all,biAnchor);assert.equal(p.operation,'read_shipment_lines');assert.equal(p.location,'Glavno');assert.equal(p.commercial.from_date,'2026-11-30');assert.equal(p.commercial.through_date,'2026-12-06');assert.equal(report('A isporuke u istom razdoblju?',all,{...biAnchor,history:{...biAnchor.history,scopeUnresolved:true}}).kind,'clarify');}]);
cases.push(['02BO shipment to dated purchase orders preserves supplier and date, requires organization confirmation; no shipment status reuse',()=>{const a={product:'Fixture towels',location:'Fixture store',shipment:{filter:{commercial_status:'received',commercial_period:'fixed',from_date:'2026-12-01',through_date:'2026-12-31',supplier:'Tekstil'}}};const p=report('A narudžbenice?',all,a);assert.equal(p.kind,'clarify');assert.equal(p.pending.commercial.commercial_status,'all');assert.equal(p.pending.commercial.supplier,'Tekstil');const q=bnReply('na razini organizacije',all,p.pending);assert.equal(q.kind,'report');assert.equal(q.location,undefined);assert.equal(q.commercial.from_date,'2026-12-01');assert.equal(report('A narudžbenice?',all,{...a,shipment:{...a.shipment,pending:true}}).kind,'clarify');}]);
cases.push(['02BO unrestricted shipment to full procurement with known warehouse and dates, restricted shipment cannot broaden',()=>{const a={product:'Fixture towels',location:'Fixture store',shipment:{filter:{commercial_status:'open',commercial_period:'fixed',from_date:'2026-12-12',through_date:'2026-12-20'}}};const p=bh('A pregled nabave u istom razdoblju?',all,a);assert.equal(p.kind,'read');assert.equal(p.query.location,'Fixture store');assert.equal(p.query.from,'2026-12-12');assert.equal(bh('A pregled nabave u istom razdoblju?',all,{...a,shipment:{filter:{...a.shipment.filter,supplier:'Tekstil'}}}).kind,'clarify');}]);
cases.push(['02BO ordinary arrival-only question uses shipment read, not full procurement, and never strips extra constraints',()=>{const q='Što stiže za ručnike u skladištu Glavno do kraja tjedna?';assert.equal(bh(q,all,null),null);const p=report(q,['read_shipment_lines'],null);assert.equal(p.kind,'report');assert.equal(p.commercial.commercial_status,'open');assert.equal(p.commercial.commercial_period,'week_end');assert.equal(p.location,'Glavno');assert.equal(report('Što stiže za ručnike i sapun do kraja tjedna?',all,null).kind,'clarify');assert.equal(report('Isporuke na čekanju za ručnike',all,null),null);assert.equal(report('Na čekanju isporuke za ručnike',all,null).commercial.commercial_status,'pending');}]);
cases.push(['02BN dated order-only transition keeps exact period, short org confirmation and no catalog dependency',()=>{const permitted=all.filter(x=>x!=='read_product_procurement_context');const plan=report('A narudžbenice?',permitted,biAnchor);assert.equal(plan.kind,'clarify');assert.equal(plan.pending.operation,'read_purchase_order_lines');const p=bnReply('na razini organizacije',permitted,plan.pending);assert.equal(p.kind,'report');assert.equal(p.product,'ručnike');assert.equal(p.location,undefined);assert.equal(p.commercial.from_date,'2026-11-30');assert.equal(p.commercial.through_date,'2026-12-06');assert.equal(bnReply('na razini organizacije',permitted.filter(x=>x!=='read_purchase_order_lines'),plan.pending).kind,'blocked');assert.equal(bnReply('some unrelated question',permitted,plan.pending),null);}]);
cases.push(['02BN direct filtered order-only and successive supplier/status/period refinements',()=>{const permitted=all.filter(x=>x!=='read_product_procurement_context');let p=report('Purchase orders for Fixture towels from supplier Tekstil from 2026-12-01 to 2026-12-31 only open purchase orders',permitted,null);assert.equal(p.operation,'read_purchase_order_lines');assert.equal(p.commercial.supplier,'Tekstil');const a={product:p.product,commercial:{operation:p.operation,filter:p.commercial}};p=report('A samo odobrene narudžbenice?',permitted,a);assert.equal(p.operation,'read_purchase_order_lines');assert.equal(p.commercial.commercial_status,'approved');assert.equal(p.commercial.from_date,'2026-12-01');assert.equal(p.commercial.supplier,'Tekstil');assert.equal(report('A od dobavljača Drugi?',permitted,a).commercial.supplier,'Drugi');assert.equal(report('A prošli mjesec?',permitted,a).operation,'read_purchase_order_lines');}]);
cases.push(['02BN pending scope confirmation retains full linked report and rejects malformed dates',()=>{const p=report('A samo otvorene narudžbenice i primitci?',all,biAnchor);assert.equal(p.kind,'clarify');assert.equal(p.pending.operation,'catalog_and_orders');const result=bnReply('across the organization',all,p.pending);assert.equal(result.commercial.commercial_status,'open');assert.equal(result.commercial.through_date,'2026-12-06');assert.equal(bnReply('across the organization',all,{...p.pending,commercial:{...p.pending.commercial,from_date:'2026-02-30'}}).kind,'clarify');}]);
cases.push(['02BN short procurement repeats same fixed period instead of undated fallback; unresolved anchors fail closed',()=>{const a={...bhAnchor,location:'Glavno'};for(const q of ['A što stiže?','A trebamo li ih još naručiti?','And what is coming?']){const p=bh(q,all,a);assert.equal(p.kind,'read');assert.equal(p.query.location,'Glavno');assert.equal(p.query.from,'2026-12-12');assert.equal(p.query.through,'2026-12-13');assert.equal(bh(q,all,{...a,procurement:{...a.procurement,pending:'product'}}).kind,'clarify');}assert.equal(naturalFollow('A što stiže?',all,biAnchor).kind,'clarify');assert.equal(naturalFollow('A koliko ih je raspoloživo?',all,{...biAnchor,history:{...biAnchor.history,scopeUnresolved:true}}).kind,'clarify');}]);
cases.push(['02BN missing dates or unresolved location cannot silently widen to undated orders',()=>{assert.equal(report('A narudžbenice?',all,{...biAnchor,history:{...biAnchor.history,scopeUnresolved:true}}).kind,'clarify');assert.equal(report('A isporuke?',all,biAnchor).kind,'clarify');assert.equal(report('A narudžbenice?',all,{...bjAnchor,commercial:{...bjAnchor.commercial,pending:true}}).kind,'clarify');}]);
cases.push(['02BN previously restrictive commercial status and supplier stay unless explicitly changed',()=>{const a={...bjAnchor,commercial:{filter:{...bjAnchor.commercial.filter,commercial_status:'approved'}}};const p=report('A narudžbenice i primitci na razini organizacije u istom razdoblju?',all,a);assert.equal(p.commercial.commercial_status,'approved');assert.equal(p.commercial.supplier,'Tekstil');const q=report('A sve narudžbenice i primitci?',all,a);assert.equal(q.commercial.commercial_status,'all');assert.equal(q.commercial.supplier,'Tekstil');}]);
cases.push(['02BN explicit product change in resolved stock history retains scope',()=>{const p=report('proizvod Sapun',all,biAnchor);assert.equal(p.product,'Sapun');assert.equal(p.location,'Glavno');assert.equal(p.history.start_date,'2026-11-30');}]);
cases.push(['02BN procurement to order-only keeps open default; explicit all changes it, same-period shorthand keeps dates',()=>{const p=report('A narudžbenice na razini organizacije u istom razdoblju?',all,bhAnchor);assert.equal(p.operation,'read_purchase_order_lines');assert.equal(p.commercial.commercial_status,'open');assert.equal(p.commercial.from_date,'2026-12-12');const q=report('A sve narudžbenice na razini organizacije?',all,bhAnchor);assert.equal(q.commercial.commercial_status,'all');const a={...bjAnchor,commercial:{operation:'read_purchase_order_lines',filter:{commercial_status:'approved',commercial_period:'all',supplier:'Tekstil'}}};const z=report('A narudžbenice?',all,a);assert.equal(z.commercial.commercial_period,'all');assert.equal(z.commercial.commercial_status,'approved');assert.equal(z.commercial.supplier,'Tekstil');assert.equal(report('A narudžbenice u istom razdoblju?',all,a).kind,'clarify');}]);
cases.push(['02CE direct HR/EN dated consumption uses existing exact movement operation and calendar',()=>{for(const q of ['Evidentirana potrošnja za Ručnici u skladištu Glavno od 2026-12-01 do 2026-12-12','Recorded consumption for Ručnici in warehouse Glavno from 2026-12-01 to 2026-12-12']){const p=report(q,all,null);assert.equal(p.kind,'report');assert.equal(p.operation,'read_stock_movements');assert.equal(p.product,'Ručnici');assert.equal(p.location,'Glavno');assert.equal(p.history.start_date,'2026-12-01');assert.equal(p.history.end_date_exclusive,'2026-12-13');assert.equal(report(q,all.filter(x=>x!==mv),null).kind,'blocked');}}]);
cases.push(['02CE consumption follow-up preserves resolved exact period; no undated or filtered substitution',()=>{const p=report('A potrošnja?',all,biAnchor);assert.equal(p.operation,'read_stock_movements');assert.equal(p.product,biAnchor.product);assert.equal(p.location,biAnchor.location);assert.deepEqual(JSON.parse(JSON.stringify(p.history)),biAnchor.history.filter);for(const q of ['Potrošnja za Ručnici','Consumption for Fixture towels; from 2026-12-01','Potrošnja za Ručnici od dobavljača Tekstil prošli tjedan','Potrošnja za Ručnici od 2026-02-30 do 2026-03-01'])assert.equal(report(q,all,null).kind,'clarify');assert.equal(report('A potrošnja?',all,null).kind,'clarify');assert.equal(report('A potrošnja?',all,{...biAnchor,history:{...biAnchor.history,scopeUnresolved:true}}).kind,'clarify');}]);
for(const [name,fn] of cases) {fn();console.log('PASS '+name);}
console.log(`${cases.length}/${cases.length} frontend context/transpile checks PASS`);
