# Inventory Playwright — Batch 246 R2 Products correction

## Files

- `playwright-inventory/scripts/prepare-batch-246-runtime.mjs` — three strict, id-scoped Playwright locator corrections applied ONLY in the CI runner after the existing Batch 246 preparation; no original assertions, test IDs, or permissions changed.
- `src/pages/products/ProductCostGovernanceReviewPanel.tsx` — restore the existing read-only Review Pack CSV export in the review-queue header while keeping the intentionally hidden duplicate FT183 cards hidden.

## Why

- TPROD-065 and TPROD-071 target four dropdown indexes although each uploaded current Products component has only three dropdown elements. Change the sort index from 2 to 1 and direction from 3 to 2; retain all exact API-parameter assertions.
- TPROD-076 locates a button indirectly via a stat subtitle; locate `Refresh Governance` inside its named governance section instead. Retain the fetch-count assertion.
- TPROD-077 expects the evidence export enabled. Current UI hides the closeout cards containing this button. Provide an export action in the visible review queue without re-enabling duplicate cards. The missing synthetic review-row label remains unverified until rerun.

## Deployment and verification

1. Extract this ZIP into the existing frontend repository, preserving folders and merging these TWO files (do not delete other files or copy the whole old source tree).
2. Commit/push to GitHub. Wait for the frontend production deployment to complete.
3. GitHub Actions → **Inventory - original 9900 Playwright suite** → **Run workflow** → group `BULK_SAFE_17` and confirmation `ORIGINALTESTS`.
4. Upload that run's `logs_....zip` here.

The local review confirms exact source anchors and AST syntax. No live Playwright tests have been run in this environment; the four failures remain UNVERIFIED pending the new GitHub run. Cumulative confirmed result remains **2,700/2,938**, not 2,704.

**Important:** The three separate `B246-APPLICATION-CHANGED-FILES` GitHub fixes (Sessions, Product Packages, Shipments) are *not* included in this Products-only ZIP and are not claimed deployed or green.
