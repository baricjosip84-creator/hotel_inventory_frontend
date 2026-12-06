'use strict';
// Separate read-only visual inspection. No production source changes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'visual-capture-output');
const FRONTEND = 'https://hotel-inventory-frontend-mauve.vercel.app';
const MAX_TILES = 16, MAX_TABS = 60;
const SAFE_READS = new Set(['GET','HEAD','OPTIONS']);
const LOGIN = /^\/(?:api\/)?(?:platform\/)?auth\/(?:login|refresh)\/?$/;
const SECRET_SELECTOR = 'input[type=password],input[type=email],input[type=tel],input[autocomplete=one-time-code],input[name*=token i],input[name*=secret i],input[name*=password i],textarea[name*=secret i],textarea[name*=token i], [data-secret], [data-sensitive]';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const slug = v => String(v).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90) || 'root';
const prop = (obj, key) => obj.properties.find(p => ts.isPropertyAssignment(p) && p.name && (p.name.text === key));
function discoverRoutes(source) {
  const ast = ts.createSourceFile('router.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let router;
  function scan(n) { if (ts.isCallExpression(n) && n.expression.getText(ast)==='createBrowserRouter' && ts.isArrayLiteralExpression(n.arguments[0])) router=n.arguments[0]; ts.forEachChild(n,scan); }
  scan(ast); if (!router) throw Error('Cannot discover router from current source');
  const routes=[];
  function walk(arr,parent='') {
    for (const n of arr.elements) {
      if (!ts.isObjectLiteralExpression(n)) continue;
      const p=prop(n,'path'), ch=prop(n,'children'), el=prop(n,'element');
      const raw=p && ts.isStringLiteral(p.initializer)?p.initializer.text:null;
      const route=raw===null?parent:raw.startsWith('/')?raw:('/'+[parent.replace(/^\//,''),raw].filter(Boolean).join('/'));
      if (ch && ts.isArrayLiteralExpression(ch.initializer)) {walk(ch.initializer,route); continue;}
      if (raw===null) continue;
      if (raw==='*') continue;
      const expr=el?.initializer.getText(ast)||'';
      routes.push({route,scope:route.startsWith('/platform/')?'platform':'tenant',component:([...expr.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)].map(m=>m[1]).filter(x=>!['ProtectedRoute','PlatformProtectedRoute'].includes(x)).at(0)||'unknown'),line:ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1,dynamic:/[:*]/.test(route),publicLogin:route==='/login'||route==='/platform/login'});
    }
  }
  walk(router); return [...new Map(routes.map(r=>[r.route,r])).values()];
}
function permitted(method, rawUrl, frontend=FRONTEND, backend='') {
  let u; try {u=new URL(rawUrl);} catch {return false;}
  if (u.protocol!=='https:') return false;
  const trustedFrontend=u.origin===frontend;
  let trustedBackend=false;
  if(backend) { try {trustedBackend=u.origin===new URL(backend).origin;} catch {return false;} }
  else trustedBackend=/(?:^|\.)onrender\.com$/i.test(u.hostname);
  if (!trustedFrontend&&!trustedBackend) return false;
  if (SAFE_READS.has(method)) return true;
  return method==='POST' && LOGIN.test(u.pathname) && !u.search;
}
function routeInventory() {return discoverRoutes(fs.readFileSync(path.join(ROOT,'src/app/router.tsx'),'utf8'));}
function selfCheck(routes) {
  for(const p of ['/dashboard','/products','/stock','/shipments','/purchase-orders','/platform/dashboard']) assert(routes.some(x=>x.route===p),`Missing route ${p}`);
  assert.equal(new Set(routes.map(x=>x.route)).size,routes.length);
  assert(permitted('GET',FRONTEND+'/dashboard'));
  assert(permitted('POST',FRONTEND+'/api/auth/login'));
  assert(permitted('POST',FRONTEND+'/api/platform/auth/refresh'));
  for(const method of ['POST','PATCH','DELETE','PUT']) assert(!permitted(method,FRONTEND+'/api/shipments'));
  assert(!permitted('POST','https://evil.example/api/auth/login'));
  assert(!permitted('POST','https://evil.onrender.com/api/auth/login',FRONTEND,'https://backend.onrender.com'));
  assert(!permitted('POST',FRONTEND+'/api/auth/logout'));
  assert(!permitted('GET','http://hotel-inventory-frontend-mauve.vercel.app/dashboard'));
  assert(!permitted('GET','https://evil.example/a'));
  console.log(`Route and safety assertions passed; ${routes.length} explicit routes (${routes.filter(r=>r.scope==='tenant').length} tenant/public, ${routes.filter(r=>r.scope==='platform').length} platform/public).`);
}
// DOM metrics: inventory visible control families, using actual computed styles, not CSS guesses.
async function snapshotControls(page) {
  return page.evaluate(()=>{
    const root=document.querySelector('main')||document.body;
    const selector='button,[role=button],a[href],input,select,textarea,[role=tab],table,dialog,[role=dialog],form';
    const elements=[...new Set(root.querySelectorAll(selector))];
    return elements.filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&!e.closest('[aria-hidden=true]');}).map(e=>{
      const s=getComputedStyle(e), r=e.getBoundingClientRect();
      const tag=e.tagName.toLowerCase(), role=e.getAttribute('role')||'';
      const text=(tag==='button'||role==='button'||role==='tab')?(e.getAttribute('aria-label')||e.innerText||'').trim().replace(/\s+/g,' ').slice(0,120):'';
      return {tag,role,text,type:e.getAttribute('type')||'',className:typeof e.className==='string'?e.className.slice(0,180):'',background:s.backgroundColor,color:s.color,border:s.borderTopColor,borderWidth:s.borderTopWidth,radius:s.borderTopLeftRadius,fontSize:s.fontSize,fontWeight:s.fontWeight,height:Math.round(r.height),width:Math.round(r.width),disabled:!!e.disabled||e.getAttribute('aria-disabled')==='true'};
    });
  });
}
function actionFamily(c) {
  const t=c.text.toLowerCase();
  if(c.role==='tab')return 'tabs';
  if(c.tag==='table')return 'tables';
  if(c.tag==='form'||c.tag==='dialog'||c.role==='dialog')return 'forms-and-dialogs';
  if(['input','select','textarea'].includes(c.tag))return 'fields';
  if(/\b(export|download|print)\b/.test(t))return 'export-download-print';
  if(/\b(edit|modify)\b/.test(t))return 'edit';
  if(/\b(create|add|new)\b/.test(t))return 'create-add';
  if(/\b(save|submit|apply)\b/.test(t))return 'save-apply';
  if(/\b(delete|remove|reject|void|cancel order)\b/.test(t))return 'destructive-candidates';
  if(/\b(approve|receive|confirm|complete|finalize)\b/.test(t))return 'operational-actions';
  if(/\b(cancel|close|back|clear|reset)\b/.test(t))return 'secondary-actions';
  return c.tag==='a'?'links':'other-controls';
}
async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(()=>{});
  await page.waitForLoadState('networkidle',{timeout:4500}).catch(()=>{});
  await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))])).catch(()=>{});
  await delay(400);
}
async function scrollInfo(page, mode='set', y=0) {
  return page.evaluate(({mode,y})=>{
    const candidates=[...document.querySelectorAll('[data-route-scroll-container]'),document.scrollingElement].filter(Boolean);
    const list=[...new Set(candidates)].filter(e=>e.clientHeight>0 && e.getBoundingClientRect().width>0);
    const e=list.sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0]||document.scrollingElement;
    if(mode==='set')e.scrollTop=y;
    return {top:Math.round(e.scrollTop),height:e.clientHeight,total:e.scrollHeight};
  },{mode,y});
}
async function mask(page, file) {
  // Mask credential fields and secret-shaped values. Not a substitute for using a demo tenant.
  const masked=page.locator(SECRET_SELECTOR);
  await page.screenshot({path:file,animations:'disabled',caret:'hide',mask:[masked],maskColor:'#8996a5',timeout:15000});
}
async function captureState(page, base, state, report, {fromTop=true,tiles=true}={}) {
  const folder=path.join(OUT,base);fs.mkdirSync(folder,{recursive:true});
  const entry={state,files:[],status:'partial',controls:0};report.states.push(entry);
  try {
    const initial=await scrollInfo(page,fromTop?'set':'get',0); await delay(150);
    if(!fromTop&&tiles&&initial.top>3){
      const name=`${slug(state)}-anchor.png`;await mask(page,path.join(folder,name));entry.files.push(`${base}/${name}`);
    }
    const pos=new Set();let top=tiles?0:initial.top;
    for(let i=0;i<(tiles?MAX_TILES:1);i++) {
      const info=await scrollInfo(page,'set',top);await delay(100);
      if(pos.has(info.top))break;pos.add(info.top);
      const name=`${slug(state)}-${String(i+1).padStart(2,'0')}.png`;
      await mask(page,path.join(folder,name)); entry.files.push(`${base}/${name}`);
      if(info.top+info.height>=info.total-3){entry.status='captured';break;}
      if(!tiles){entry.status='captured-viewport-only';break;}
      top=Math.min(info.total-info.height,info.top+Math.max(100,info.height-100));
    }
    if(entry.status==='partial')entry.note=`Scroll capture limited to ${MAX_TILES} viewport images`;
    const controls=await snapshotControls(page);entry.controls=controls.length;
    fs.writeFileSync(path.join(folder,`${slug(state)}-controls.json`),JSON.stringify(controls.map(c=>({...c,family:actionFamily(c)})),null,2));
  } catch {entry.status='capture-error';entry.note='Screenshot or DOM collection failed';}
  return entry;
}
async function captureNavigation(page,scope,report) {
  const item={route:scope==='tenant'?'/dashboard':'/platform/dashboard',scope,status:'navigation-evidence',states:[]};
  report.navigation.push(item);
  const dir=path.join(OUT,scope,'000-navigation');fs.mkdirSync(dir,{recursive:true});
  try {
    const nav=page.locator('aside nav, aside, nav').first();
    if(!await nav.isVisible().catch(()=>false)){item.status='not-found';return;}
    const info=await page.evaluate(()=>{
      const a=document.querySelector('aside');if(!a)return null;
      const els=[a,...a.querySelectorAll('nav,div')].filter(e=>e.clientHeight>0&&e.scrollHeight-e.clientHeight>5&&['auto','scroll'].includes(getComputedStyle(e).overflowY));
      const e=els.sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0];
      if(!e)return null;e.setAttribute('data-visual-capture-nav','true');return {total:e.scrollHeight,height:e.clientHeight};
    });
    const state={state:'sidebar',files:[],status:'partial'};item.states.push(state);
    if(!info){await mask(page,path.join(dir,'sidebar-01.png'));state.files.push(`${scope}/000-navigation/sidebar-01.png`);state.status='viewport-only';return;}
    const loc=page.locator('[data-visual-capture-nav=true]');
    const seen=new Set();let y=0;
    for(let i=0;i<MAX_TILES;i++){
      const actual=await loc.evaluate((e,y)=>{e.scrollTop=y;return Math.round(e.scrollTop);},y);if(seen.has(actual))break;seen.add(actual);await delay(100);
      const name=`sidebar-${String(i+1).padStart(2,'0')}.png`;await mask(page,path.join(dir,name));state.files.push(`${scope}/000-navigation/${name}`);
      if(actual+info.height>=info.total-3){state.status='captured';break;}
      y=Math.min(info.total-info.height,actual+Math.max(100,info.height-90));
    }
    await loc.evaluate(e=>{e.scrollTop=0;e.removeAttribute('data-visual-capture-nav');});item.status=state.status;
  }catch{item.status='capture-error';}
}
async function safeNavigate(page, route, base) {
  await page.goto(base+route,{waitUntil:'domcontentloaded',timeout:35000});
  await settle(page);
  if(!['/login','/platform/login'].includes(route)) {
    await page.locator('main').first().waitFor({state:'visible',timeout:16000}).catch(()=>{});
    await settle(page);
  }
  return new URL(page.url()).pathname;
}
async function login(page, scope, base, report) {
  const loginPath=scope==='platform'?'/platform/login':'/login';
  const email=process.env[scope==='platform'?'VISUAL_PLATFORM_EMAIL':'VISUAL_TENANT_EMAIL'];
  const password=process.env[scope==='platform'?'VISUAL_PLATFORM_PASSWORD':'VISUAL_TENANT_PASSWORD'];
  if(!email||!password){report.auth[scope]='missing existing test-account secrets';return false;}
  try {
    await safeNavigate(page,loginPath,base);
    const lp={route:loginPath,scope,status:'public-login',states:[]};report.pages.push(lp);
    await captureState(page,`${scope}/000-login`,'login-before-credentials',lp);
    const form=page.locator('form[data-auth-form="true"]').first();
    await form.locator('input[type=email]').fill(email,{timeout:15000});
    await form.locator('input[type=password]').fill(password,{timeout:15000});
    await form.locator('button[type=submit]').click({timeout:15000});
    await page.waitForURL(u=>u.origin===base && (scope==='platform'?u.pathname.startsWith('/platform/')&&u.pathname!=='/platform/login':u.pathname==='/dashboard'),{timeout:45000});
    await settle(page);report.auth[scope]='authenticated';return true;
  }catch{report.auth[scope]='login not verified (credentials, MFA, permission or connectivity)';return false;}
}
// Only UI-opening actions verified in the archived source; never generic button clicking.
const OPENERS={'/suppliers':['Add supplier','Edit'],'/users':['Create user'],'/stock':['Opening stock setup'],'/outbound':['New customer order','Add customer']};
async function capturePage(page,r,index,base,report) {
  const item={...r,states:[],status:'not-captured'};report.pages.push(item);
  const dir=`${r.scope}/${String(index).padStart(3,'0')}-${slug(r.route)}`;
  if(r.dynamic){item.status='dynamic-route-needs-record';return;}
  try {
    const actual=await safeNavigate(page,r.route,base);item.actualRoute=actual;
    if(actual!==r.route){item.status='redirected';return;}
    if(!(await page.locator('main').first().isVisible().catch(()=>false))){item.status='no-visible-main';return;}
    const first=await captureState(page,dir,'default',item);item.status=first.status==='captured'?'captured':'partial';
    // Enumerate only actual tab-role controls from the rendered main area. No Save/Submit/Execute buttons.
    const tabSel=page.locator('main [role=tab]');
    const seen=new Set();let n=0;
    while(n<MAX_TABS) {
      const descriptors=await tabSel.evaluateAll(els=>els.map((e,i)=>({i,label:(e.getAttribute('aria-label')||e.innerText||'').trim().replace(/\s+/g,' ').slice(0,100),selected:e.getAttribute('aria-selected')==='true',disabled:e.disabled||e.getAttribute('aria-disabled')==='true',visible:!!(e.getBoundingClientRect().width&&e.getBoundingClientRect().height)&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[aria-hidden=true]')})));
      const next=descriptors.find(t=>t.visible&&!t.disabled&&!seen.has(t.label)&&t.label);
      if(!next)break;
      seen.add(next.label);n++;
      if(next.selected){item.states.push({state:`tab-${n}-${next.label}`,status:'already-selected',files:[]});continue;}
      try {
        const tab=tabSel.nth(next.i);
        if((await tab.getAttribute('role'))!=='tab'||(await tab.evaluate(e=>(e.getAttribute('aria-label')||e.innerText||'').trim().replace(/\s+/g,' ').slice(0,100)))!==next.label)throw Error('tab changed');
        await tab.click({timeout:6000});await settle(page);
        if(new URL(page.url()).pathname!==r.route){item.states.push({state:`tab-${n}-${next.label}`,status:'navigated-away',files:[]});break;}
        const selected=await tab.getAttribute('aria-selected').catch(()=>null);
        if(selected!=='true'){item.states.push({state:`tab-${n}-${next.label}`,status:'selection-not-verified',files:[]});continue;}
        await captureState(page,dir,`tab-${n}-${next.label}`,item,{fromTop:false});
      }catch{item.states.push({state:`tab-${n}-${next.label}`,status:'tab-not-opened',files:[]});}
    }
    if(n===MAX_TABS)item.tabLimitReached=true;
    for(const [i,label] of (OPENERS[r.route]||[]).entries()) {
      await safeNavigate(page,r.route,base);
      const button=page.locator('main').getByRole('button',{name:label,exact:true}).first();
      if(!await button.isVisible().catch(()=>false)||!await button.isEnabled().catch(()=>false)){item.states.push({state:`form-${i+1}-${label}`,status:'opener-unavailable',files:[]});continue;}
      try{await button.click({timeout:6000});await settle(page);await captureState(page,dir,`form-${i+1}-${label}`,item,{fromTop:false,tiles:false});}
      catch{item.states.push({state:`form-${i+1}-${label}`,status:'opener-failed',files:[]});}
    }
  }catch{item.status='navigation-error';}
}
function saveReport(report,routes) {
  const coverage=routes.map(r=>{const p=report.pages.find(x=>x.route===r.route);return {...r,status:p?.status||'not-attempted',actualRoute:p?.actualRoute||'',images:p?.states?.reduce((s,x)=>s+x.files.length,0)||0};});
  report.coverage=coverage;
  fs.writeFileSync(path.join(OUT,'coverage.json'),JSON.stringify(report,null,2));
  const rows=['scope,route,component,status,actualRoute,images',...coverage.map(r=>[r.scope,r.route,r.component,r.status,r.actualRoute,r.images].map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(','))];
  fs.writeFileSync(path.join(OUT,'coverage.csv'),rows.join('\n')+'\n');
  const lines=['# Visual capture coverage','','Read-only browser evidence from deployed application. Authentication/session refresh may create session/audit records. No business actions submitted.','Captured means a rendered page was saved, not that every feature or workflow passed. Screenshots are from test data and must be checked before sharing.','',`Source commit: ${process.env.GITHUB_SHA||'local'}`,`Tenant authentication: ${report.auth.tenant||'not attempted'}`,`Platform authentication: ${report.auth.platform||'not attempted'}`,`Total explicit routes: ${routes.length}`,`Routes with images: ${coverage.filter(x=>x.images>0).length}`,`Screenshots: ${coverage.reduce((s,x)=>s+x.images,0)}`,`Blocked non-auth write requests: ${report.blockedWrites}`, '', '| Scope | Route | Status | Screenshots |','|---|---|---|---:|',...coverage.map(r=>`| ${r.scope} | ${r.route} | ${r.status} | ${r.images} |`),'','## Limitations','- Dynamic records, undiscovered nested tabs, role-restricted pages, viewport limits and dialogs requiring business mutations are not guaranteed covered.','- Some pages use POST for read-only computation; those are blocked too. Screens may show incomplete/error states.','- Computed-style inventories are candidates for grouping; not final design decisions.','- No HAR, traces, storage state, request bodies, credentials or response payloads are exported.'];
  fs.writeFileSync(path.join(OUT,'READ_ME_FIRST.md'),lines.join('\n')+'\n');
}
function groupControlStyles(){
  const groups=new Map();
  function visit(folder){for(const e of fs.readdirSync(folder,{withFileTypes:true})){
    const full=path.join(folder,e.name);
    if(e.isDirectory()){visit(full);continue;}
    if(!e.name.endsWith('-controls.json'))continue;
    let rows;try{rows=JSON.parse(fs.readFileSync(full,'utf8'));}catch{continue;}
    const source=path.relative(OUT,full).replaceAll(path.sep,'/');
    for(const c of rows){const sig=JSON.stringify([c.family,c.tag,c.role,c.background,c.color,c.border,c.borderWidth,c.radius,c.fontSize,c.fontWeight,c.height]);
      let g=groups.get(sig);if(!g){g={family:c.family,tag:c.tag,role:c.role,background:c.background,color:c.color,border:c.border,borderWidth:c.borderWidth,radius:c.radius,fontSize:c.fontSize,fontWeight:c.fontWeight,height:c.height,occurrences:0,examples:[],screens:new Set()};groups.set(sig,g);}
      g.occurrences++;g.screens.add(source);if(c.text&&g.examples.length<8&&!g.examples.includes(c.text))g.examples.push(c.text);
    }
  }}
  visit(OUT);
  const rows=[...groups.values()].map(g=>({...g,screens:[...g.screens]})).sort((a,b)=>a.family.localeCompare(b.family)||b.occurrences-a.occurrences);
  fs.writeFileSync(path.join(OUT,'grouped-control-styles.json'),JSON.stringify(rows,null,2));
  const columns=['family','tag','role','background','color','border','borderWidth','radius','fontSize','fontWeight','height','occurrences','examples','screens'];
  fs.writeFileSync(path.join(OUT,'grouped-control-styles.csv'),[columns.join(','),...rows.map(r=>columns.map(c=>'"'+String(Array.isArray(r[c])?r[c].join(' | '):r[c]).replace(/"/g,'""')+'"').join(','))].join('\n')+'\n');
}
async function main(){
  const routes=routeInventory();selfCheck(routes);if(process.argv.includes('--check'))return;
  if(process.env.VISUAL_CONFIRMATION!=='TESTDATA')throw Error('Test-data confirmation required');
  const base=(process.env.VISUAL_BASE_URL||FRONTEND).replace(/\/$/,'');
  if(base!==FRONTEND)throw Error('Unexpected deployed frontend origin');
  fs.mkdirSync(OUT,{recursive:true});
  const report={auth:{},pages:[],navigation:[],blockedWrites:0,blockedOtherRequests:0,started:new Date().toISOString()};
  saveReport(report,routes);
  const {chromium}=require('@playwright/test');
  const browser=await chromium.launch({headless:true});
  try {
    for(const scope of ['tenant','platform']) {
      if(scope==='platform'&&process.env.VISUAL_PLATFORM!=='true'){report.auth.platform='not requested';continue;}
      const context=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1,locale:'en-GB',serviceWorkers:'block',acceptDownloads:false});
      try {
        await context.addInitScript(()=>{if(localStorage.getItem('inventory_locale')===null)localStorage.setItem('inventory_locale','en-GB');});
        await context.routeWebSocket('**/*',ws=>ws.close());
        await context.route('**/*',async route=>{
          const req=route.request(),method=req.method().toUpperCase();
          if(permitted(method,req.url(),base,process.env.VISUAL_BACKEND_URL||''))await route.continue();
          else{if(!SAFE_READS.has(method))report.blockedWrites++;else report.blockedOtherRequests++;await route.abort('blockedbyclient');}
        });
        const page=await context.newPage();page.on('dialog',d=>d.dismiss().catch(()=>{}));
        const ok=await login(page,scope,base,report);saveReport(report,routes);
        if(!ok)continue;
        await captureNavigation(page,scope,report);
        let i=0;
        for(const r of routes.filter(x=>x.scope===scope&&!x.publicLogin)) {
          await capturePage(page,r,++i,base,report);saveReport(report,routes);
          console.log(`${scope} ${i}: ${r.route} — ${report.pages.at(-1).status}`);
          if(['/login','/platform/login'].includes(new URL(page.url()).pathname)){report.auth[scope]='session lost during capture';break;}
        }
      }finally{await context.close();}
    }
  }finally{await browser.close();report.finished=new Date().toISOString();saveReport(report,routes);groupControlStyles();}
  if(!report.pages.some(p=>!p.publicLogin&&p.route!=='/login'&&p.route!=='/platform/login'&&p.states.some(s=>s.files.length)))process.exitCode=1;
}
if(require.main===module)main().catch(()=>{console.error('Visual capture stopped; inspect coverage artifact (if produced). No secrets logged.');process.exitCode=1;});
module.exports={discoverRoutes,permitted,actionFamily,scrollInfo,captureState,captureNavigation,groupControlStyles};
