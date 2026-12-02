import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// One previously-held original spec imports Playwright's unguarded base test.
// Replace ONLY its import with the already-reviewed live production write guard.
// Do not change any original title, test callback, fixture, assertion or endpoint.
const file=path.join(root,'tests/tenant/sessions/sessions-batch33.spec.ts');
let code=fs.readFileSync(file,'utf8');
const old="from '@playwright/test';";
const replacement="from '../../../support/liveOriginalSafeTest';";
assert(code.includes('TSES-039 Revoke-all native confirmation warns that current browser will sign out'));
if(!code.includes(replacement)){
 assert.equal(code.split(old).length,2,'Unexpected Sessions test import; stop rather than guessing');
 const priorBodies=code.slice(code.indexOf('// Batch 33'));
 code=code.replace(old,replacement);
 assert.equal(code.slice(code.indexOf('// Batch 33')),priorBodies,'Original test declarations/body changed unexpectedly');
 fs.writeFileSync(file,code);
}
assert(code.includes(replacement),'Missing reviewed production network guard');
console.log('B247 SAFE IMPORT PREPARED: Sessions original uses existing request write guard; original assertions unchanged.');
