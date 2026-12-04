// B232 recheck 2: fail-closed compatibility with historical (B228-B230)
// workflow-menu assertions. B231/B232 use reviewed, temporary CI-only groups.
// No original test bodies, manifest members, authentication logic or guards change.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.dirname(root);
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'original-suite-approved.json'), 'utf8'));
const historical = Object.keys(manifest.approved_groups);
const runnerGroups = ['BULK_SAFE_12', 'BULK_SAFE_13', 'BULK_SAFE_14', 'BULK_SAFE_14_RECHECK', 'BULK_SAFE_15', 'BULK_SAFE_16', 'BULK_SAFE_17'];
for (const group of runnerGroups) {
  assert(!Object.hasOwn(manifest.approved_groups, group), `${group} must not mutate the permanent manifest`);
}
const wf = fs.readFileSync(path.join(repo, '.github/workflows/inventory-original-suite.yml'), 'utf8');
const options = wf.match(/^\s{8}options:\s*$([\s\S]*?)(?=^\s{6}confirmation:)/m);
assert(options, 'Original workflow group menu not found');
const names = [...options[1].matchAll(/^\s{10}-\s+([A-Z0-9_]+)\s*$/gm)].map(m => m[1]);
assert.deepEqual(names, ['DISCOVER_ALL', ...historical, ...runnerGroups], 'Unexpected workflow group or group order');
assert.equal(new Set(names).size, names.length, 'Duplicate workflow group choices');
for (const [batch, group, count] of [[231, 'BULK_SAFE_12', 180], [232, 'BULK_SAFE_13', 240], [233, 'BULK_SAFE_14', 500], ['233-recheck', 'BULK_SAFE_14_RECHECK', 40], [234, 'BULK_SAFE_15', 86], [235, 'BULK_SAFE_16', 209], [236, 'BULK_SAFE_17', 150]]) {
  const review = JSON.parse(fs.readFileSync(path.join(root, `batch-${batch}-review.json`), 'utf8'));
  assert.equal(review.group, group, `Review group mismatch: ${group}`);
  assert.equal(review.batch, batch, `Review batch mismatch: ${group}`);
  assert.equal(review.selected.length, count, `Reviewed test count mismatch: ${group}`);
  assert(wf.includes("if: ${{ inputs.group == '" + group + "' }}"), `Missing gated group: ${group}`);
}
// Exactly these 10 older assertions assumed no additional future groups.
// Their seven-group extension is now committed. Verify the exact expression
// without rewriting source in CI.
const files = [
  'check-batch-228-recheck-contract.mjs',
  'check-batch-229-contract.mjs',
  'check-batch-229-recheck-contract.mjs',
  'check-batch-229-recheck2-contract.mjs',
  'check-batch-229-recheck3-contract.mjs',
  'check-batch-229-recheck4-contract.mjs',
  'check-batch-229-recheck5-contract.mjs',
  'check-batch-229-recheck6-contract.mjs',
  'check-batch-230-contract.mjs',
  'check-batch-230-recheck-contract.mjs',
];
const matcher = /\['DISCOVER_ALL',\.\.\.Object\.keys\((?:manifest\.approved_groups|approved\.approved_groups|approved)\)\]/g;
let verified = 0;
for (const file of files) {
  const filename = path.join(root, 'scripts', file);
  const original = fs.readFileSync(filename, 'utf8');
  const expectedSuffix = runnerGroups.map(g=>`'${g}'`).join(',');
  const extendedMatcher = new RegExp(matcher.source.slice(0,-2) + ',' + expectedSuffix + '\\]', 'g');
  assert.equal([...original.matchAll(matcher)].length, 0, `${file}: obsolete historical menu assertion`);
  assert.equal([...original.matchAll(extendedMatcher)].length, 1, `${file}: expected exactly one committed extended menu assertion`);
  verified++;
}
assert.equal(verified, 10);
// The principal baseline verifier independently pins the runner-only review
// catalogue. Verify the committed extension; historical manifest is unchanged.
const mainPath = path.join(root, 'scripts', 'verify-original-suite.mjs');
const main = fs.readFileSync(mainPath, 'utf8');
const entry = "  { group: 'BULK_SAFE_16', batch: 235, count: 209 },";
const expandedEntry = entry + "\n  { group: 'BULK_SAFE_17', batch: 236, count: 150 },";
const contract = '`check-batch-${batch}-contract.mjs`,';
const expandedContract = "batch === 236 ? 'check-batch-236-fixtures.mjs' : " + contract;
assert.equal(main.split(expandedEntry).length - 1, 1, 'Main verifier B236 catalogue missing');
assert.equal(main.split(expandedContract).length - 1, 1, 'Main verifier B236 contract missing');
console.log('PASS B236 main verifier and 10 committed historical menu assertions: exactly 7 reviewed runner-only groups; no source mutations.');
