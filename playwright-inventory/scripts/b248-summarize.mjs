import fs from 'node:fs';
import assert from 'node:assert/strict';
const report=JSON.parse(fs.readFileSync('batch-247-closure.json','utf8'));
const expected=new Set(report.remaining.filter(x=>x.surface==='disposable_only').map(x=>x.id));
assert.equal(expected.size,228);
const resultFile='b248-browser-ui-results.json';
const found=new Map();
if(fs.existsSync(resultFile)){
 const data=JSON.parse(fs.readFileSync(resultFile,'utf8'));
 const walk=(suite)=>{
  for(const spec of suite.specs??[]){
   const id=spec.title.match(/^([A-Z][A-Z0-9]+-\d{3})\b/)?.[1];
   if(!id)continue;
   if(found.has(id))throw new Error(`Duplicate original ID: ${id}`);
   const tests=spec.tests??[];
   const passed=tests.length===1 && tests[0].expectedStatus==='passed' && tests[0].results?.some(x=>x.status==='passed');
   found.set(id,passed?'PASS':'FAIL');
  }
  for(const child of suite.suites??[])walk(child);
 };
 for(const suite of data.suites??[])walk(suite);
}
assert([...found.keys()].every(id=>expected.has(id)),'Unexpected test executed');
const pass=[...expected].filter(id=>found.get(id)==='PASS');
const fail=[...expected].filter(id=>found.get(id)==='FAIL');
const unrun=[...expected].filter(id=>!found.has(id));
const md=[
 '# Batch 248 — Original Playwright UI checks, simulated accounts',
 '',
 '> **Not production permission testing.** All accounts, tokens, and API responses in this run are browser-only mocks, served by the transient GitHub runner. These checks do NOT count toward the 2,710/2,938 genuine end-to-end pass total.',
 '',
 `- Simulated-UI PASS: ${pass.length}/228`,
 `- Simulated-UI FAIL: ${fail.length}`,
 `- Not run: ${unrun.length}`,
 `- Real tenant acceptance still: 2710/2938 (92.24%); 228 not genuinely verified`,
 '',
 `## Simulated failures (${fail.length})`,...fail.map(x=>`- ${x}`),'',
 `## Simulated not run (${unrun.length})`,...unrun.map(x=>`- ${x}`),'',
 `## Simulated passes (${pass.length})`,...pass.map(x=>`- ${x}`),'',
 'No real stock, user roles, database rows, or external services were modified by this job.'
 ];
 fs.writeFileSync('B248_SIMULATED_UI_RESULTS.md',md.join('\n')+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md.slice(0,12).join('\n')+'\n');
 console.log(`B248 SIMULATED-UI: ${pass.length} PASS, ${fail.length} FAIL, ${unrun.length} NOT RUN / 228. Real E2E tenant count remains 2710/2938.`);
 if(pass.length!==228)process.exitCode=1;
