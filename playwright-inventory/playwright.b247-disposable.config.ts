import { defineConfig, devices } from '@playwright/test';
import ledger from './batch-247-closure.json';
const ids=ledger.remaining.filter(x=>x.surface==='disposable_only');
if(ids.length!==228)throw new Error('B247 isolated-role allowlist must contain exactly 225 originals');
const origin=process.env.PW_B247_DISPOSABLE_ORIGIN || 'http://127.0.0.1:5173';
export default defineConfig({
  testDir:'./tests',
  testMatch:[...new Set(ids.map(x=>`**/${x.file}`))],
  grep:new RegExp(`\\b(?:${ids.map(x=>x.id).join('|')})\\b`),
  fullyParallel:false,
  workers:3,
  retries:0,
  forbidOnly:true,
  timeout:150_000,
  expect:{timeout:15_000},
  reporter:[['list']],
  use:{baseURL:origin,trace:'off',screenshot:'off',video:'off',serviceWorkers:'block'},
  projects:[{name:'B247-isolated-role-originals',use:{...devices['Desktop Chrome']}}]
});
