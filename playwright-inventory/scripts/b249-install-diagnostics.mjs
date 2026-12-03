import fs from 'node:fs';
import assert from 'node:assert/strict';

// Runs AFTER the existing b248-prepare-simulation.mjs has adapted ONLY the
// ephemeral GitHub checkout. Never changes committed originals or assertions.
for (const [key, expected] of Object.entries({
  PW_B248_SIMULATED_ROLES:'YES', PW_B249_DIAGNOSTIC:'YES',
  PW_TEST_ENVIRONMENT:'b248-local',
  PW_BASE_URL:'http://127.0.0.1:5173',
  VITE_API_BASE_URL:'http://127.0.0.1:59999'
})) assert.equal(process.env[key],expected,`B249 safety variable ${key}`);
const file='support/liveOriginalSafeTest.ts';
const src=fs.readFileSync(file,'utf8');
const original=`      await installSimulatedNetworkFence(page);
      await use(page);
      return;`;
assert.equal(src.split(original).length,2,'B249 requires exactly one B248-local fixture branch');
const patched=`      await installSimulatedNetworkFence(page);
      // Diagnostic-only event listeners on the temporary GitHub browser.
      let errors = 0;
      page.on('pageerror', error => {
        if (++errors <= 12) console.error('[B249 BROWSER ERROR]', String(error.message).slice(0,500));
      });
      page.on('console', message => {
        if (message.type() === 'error' && ++errors <= 12)
          console.error('[B249 CONSOLE ERROR]', message.text().slice(0,500));
      });
      page.on('requestfailed', request => {
        if (++errors <= 12) {
          try { const u=new URL(request.url()); console.error('[B249 REQUEST FAILED]',request.method(),u.pathname,request.failure()?.errorText); }
          catch { console.error('[B249 REQUEST FAILED] invalid URL'); }
        }
      });
      try { await use(page); }
      finally {
        try {
          const browserState=await page.evaluate(() => {
            let snap=null;
            try {
              const raw=localStorage.getItem('inventory_tenant_effective_permissions');
              if(raw){const p=JSON.parse(raw);snap={role:p.role,permissionCount:Array.isArray(p.permissions)?p.permissions.length:null,
                hasGovern:Array.isArray(p.permissions)?p.permissions.includes('decision_intelligence.govern'):null};}
            }catch{}
            return {pathname:location.pathname,tokenPresent:Boolean(localStorage.getItem('inventory_access_token')),
              snapshot:snap, visibleText:(document.body?.innerText||'').slice(0,1400),
              buttons:[...document.querySelectorAll('button')].slice(0,25).map(x=>x.textContent?.trim().slice(0,80))};
          });
          console.log('[B249 BROWSER STATE]',JSON.stringify(browserState));
        }catch(error){console.log('[B249 BROWSER STATE] unavailable:',String(error).slice(0,180));}
      }
      return;`;
fs.writeFileSync(file,src.replace(original,patched));
console.log('B249 diagnostic installed temporarily. No original tests or assertions changed. No external API allowed.');
