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
const { stockAgentPageContext: context, uniquePagePosition: choose, stockAgentProductLink: link, questionPositionIsStale: stale } = mod.exports;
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
  ['assistant TSX transpile diagnostics clear',()=>compile('TenantStockAgent.tsx')]
];
for(const [name,fn] of cases) {fn();console.log('PASS '+name);}
console.log(`${cases.length}/${cases.length} frontend context/transpile checks PASS`);
