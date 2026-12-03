import { defineConfig, devices } from '@playwright/test';
import ledger from './batch-247-closure.json';
const held=ledger.remaining.filter(x=>x.surface==='disposable_only');
if(held.length!==228)throw new Error('B248 original 228-case selection changed');
if(process.env.PW_BASE_URL!=='http://127.0.0.1:5173' || process.env.PW_TEST_ENVIRONMENT!=='b248-local' || process.env.PW_B248_SIMULATED_ROLES!=='YES' || process.env.VITE_API_BASE_URL!=='http://127.0.0.1:59999')throw new Error('B248 must be isolated inside this GitHub runner');
export default defineConfig({
 testDir:'./tests',
 testMatch:[...new Set(held.map(x=>`**/${x.file}`))],
 grep:new RegExp(`\\b(?:${held.map(x=>x.id).join('|')})\\b`),
 fullyParallel:false,
 workers:2,
 retries:0,
 forbidOnly:true,
 timeout:90000,
 expect:{timeout:12000},
 reporter:[['list'],['json',{outputFile:'b248-browser-ui-results.json'}]],
 use:{baseURL:'http://127.0.0.1:5173',serviceWorkers:'block',trace:'retain-on-failure',screenshot:'only-on-failure',video:'off'},
 projects:[{name:'B248-browser-only-simulated-roles',use:{...devices['Desktop Chrome']}}]
});
