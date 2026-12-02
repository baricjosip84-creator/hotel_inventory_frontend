# Batch 246 R3 — Products runtime diagnostic (CI-only)

**Reason:** The supplied GitHub `B246-APPLICATION-CHANGED-FILES.zip` contains three proposed application source updates (ShipmentsPage, ProductPackagesPanel, SessionsPage). It contains **no** Playwright `error-context.md` or traces. The current workflow explicitly does not upload those files.

## Single changed source file

`playwright-inventory/scripts/prepare-batch-246-runtime.mjs`

This preserves all prior Batch 246 R2 test corrections and injects **counts only** into two CI-run original tests: TPROD-076 and TPROD-077. The diagnostic will print `B246_R3_DOM_TPROD_076` and `B246_R3_DOM_TPROD_077` in the GitHub Actions log, with only known heading/button presence counts (no credentials, URL parameters, user data, screenshots, storage state, or test fixtures). All original assertions, test IDs, network fixtures, auth gates, and security safeguards are unchanged.

**No `B246-APPLICATION-CHANGED-FILES` application fixes are included in this ZIP. Do not apply that separate artifact as part of this diagnostic.**

## User actions

1. Extract this ZIP into the root of your `hotel_inventory_frontend` project (merge/replace the one listed `.mjs` file only).
2. Commit and push to GitHub. No application deployment is required: this edits only the CI test-preparation script.
3. GitHub → Actions → `Inventory - original 9900 Playwright suite` → Run workflow → Group `BULK_SAFE_17` → Confirmation `ORIGINALTESTS` → Run workflow.
4. When it finishes, open the resulting failed run → job `original-suite` → step `Batch 246 - corrected guarded originals`; copy the lines beginning `B246_R3_DOM_`, OR download logs ZIP and upload here.

Do **not** go hunting for a Playwright report artifact; the current workflow has none.

## Verification

- `node --check` passed for the patched `.mjs` file.
- Both exact original test anchors and the protected section assertion were verified against original Products test file.
- No live or GitHub Playwright rerun was performed here. Cumulative actual confirmed tenant passes remain **2,702 / 2,938 (91.97%)**.
