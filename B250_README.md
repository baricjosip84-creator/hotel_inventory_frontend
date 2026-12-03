# Inventory Playwright — Batch 250 (3 Dec 2026)

## Confirmed B249 evidence

The GitHub workflow #1 finished green only because the B249 script always exits 0. Its three original browser assertions actually FAIL: TAPE-013, TADM-021, TUSR-042. AppLayout crashes at requires_attention when the simulated API returns {}; in the Admin test, GET /permissions/me escapes the simulated handler and fails with ERR_CONNECTION_REFUSED. No application or production defects have been established by these mock-only results.

## Changed files (only two)

1. `playwright-inventory/support/b248SimulatedSession.ts`: uses `route.fallback()` (not `route.continue()`) for intercepted GET/HEAD/OPTIONS so the synthetic `/permissions/me` route runs; provides read-only idle summary placeholders for the attention endpoints that would otherwise receive `{}`; never allows a real API connection or unmocked write.
2. `.github/workflows/inventory-b249-three-case-diagnosis.yml`: reruns the same three original tests, prints the current AppLayout attention-access lines for precise debugging, and no longer forces a false GREEN when Playwright fails. It still uploads the small diagnostic artifact on failure.

## Do exactly this

1. Extract this ZIP at the **root** of `hotel_inventory_frontend`, preserving subfolders and replacing the two files.
2. Commit/push the changed files to GitHub. No new hosting, accounts, databases, or commands are required.
3. GitHub → Actions → **Inventory - B249 3-case UI root cause (no production access)** → Run workflow → main → Run workflow.
4. Upload that run's small **Download log archive** ZIP here.

## Safety and counting

This workflow runs a local Vite frontend and a dead localhost API port. It cannot change real inventory data. It does NOT prove that real permission-specific accounts work. Genuine tenant E2E count remains **2710/2938**. B250 is checked syntactically and structurally but awaits GitHub browser verification. If the simulated attention shape is still insufficient, the workflow log prints current source lines needed to fix it precisely; no original assertions have been changed.
