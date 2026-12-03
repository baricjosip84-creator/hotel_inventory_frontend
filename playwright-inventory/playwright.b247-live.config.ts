import { defineConfig, devices } from '@playwright/test';
import ledger from './batch-247-closure.json';
const ids=ledger.remaining.filter(x=>x.surface==='production_guarded');
if(ids.length!==6)throw new Error('B247 production allowlist must contain exactly 9 reviewed originals');
const origin='https://hotel-inventory-frontend-mauve.vercel.app';
if(process.env.PW_B247_PHASE!=='discovery' && (process.env.PW_BASE_URL!==origin || process.env.PW_LIVE_ORIGINAL_READONLY!=='YES' || process.env.PW_ORIGINAL_SUITE_GROUP!=='BULK_SAFE_17')){
 throw new Error('B247 production runner requires unchanged exact-origin / reviewed worker-session / network write guards');
}
export default defineConfig({
  testDir:'./tests',
  testMatch:[...new Set(ids.map(x=>`**/${x.file}`))],
  grep:new RegExp(`\\b(?:${ids.map(x=>x.id).join('|')})\\b`),
  fullyParallel:false,
  workers:1,
  retries:0,
  forbidOnly:true,
  timeout:150_000,
  expect:{timeout:15_000},
  reporter:[['list']],
  use:{baseURL:origin,trace:'off',screenshot:'off',video:'off',serviceWorkers:'block'},
  projects:[{name:'B247-reviewed-production-originals',use:{...devices['Desktop Chrome']}}]
});
