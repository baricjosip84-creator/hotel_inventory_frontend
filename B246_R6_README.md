# Inventory Playwright — Batch 246 R6: one precise Products selector correction

## Actual GitHub results reviewed (run logs_126988636923.zip)
- The R5 prepare stage ran: `B246-R5 fixture shapes` and `B246-R5 source verified`.
- 12 selected original tenant tests actually executed.
- **11 PASS, 1 FAIL**. Newly confirmed pass: **TPROD-076**.
- Remaining failed original: **TPROD-077**.
- Confirmed cumulative: **2,703 / 2,938 tenant (92.00%)**, 235 unresolved; **2,703 / 9,900 original total (27.30%)**, 7,197 unresolved.

## Exact remaining fault
The product page currently renders **two** `Export Review Pack CSV` buttons. The existing original assertion in TPROD-077 uses an unscoped accessible name, which Playwright refuses in strict mode (`resolved to 2 elements`), before checking the enabled status. The review queue, reviewer guidance, and fixture data already rendered and passed their earlier assertions. No app crash or deployment blocker this run.

## One-file R6 patch
- `playwright-inventory/scripts/prepare-batch-246-runtime.mjs`
- At runtime, under strict exact original ID guard for `TPROD-077`, scope **only** the Review Pack CSV button locator to the `Governance review queue` heading's header container (`xpath=ancestor::div[2]`), whose DOM structure is confirmed in the uploaded Products component.
- Preserve the original `toBeEnabled()` assertion, TPROD-077 data checks, all 11 prior pass IDs and bodies, TPROD-078 disabled checks, IDs, suite selection, permissions, synthetic read-only data, and existing R5 fixture repairs.
- No frontend application files modified. No broad test/permission skipping or claiming green before GitHub rerun.

## Verification completed locally
- `node --check`: PASS
- TypeScript parser of the selected original test after locator replacement: PASS
- Exact source/test anchor checks: PASS
- ZIP integrity and SHA-256: PASS
- GitHub live Playwright results for R6: **not yet run**

## User actions
1. Extract this ZIP in the root of `hotel_inventory_frontend`, preserving folders, replacing only the one `.mjs` file.
2. Commit/push the changed file to GitHub.
3. GitHub Actions → **Inventory - original 9900 Playwright suite** → **Run workflow**. Set group `BULK_SAFE_17`; confirmation `ORIGINALTESTS`.
4. Upload that *new* run's logs ZIP. Do not select Re-run jobs.

R6 is expected to address the sole strict-mode selector conflict, but can be counted as PASS only after the actual GitHub result.
