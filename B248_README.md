# Inventory Management App — Batch 248, 3 December 2026

## Purpose

Execute **the remaining 228 original Playwright browser assertions** using the current frontend in the EXISTING GitHub Actions service, with **local fake roles/API replies and no external testing environment**. The execution uses a temporary Vite process inside the GitHub runner. It does NOT create a Vercel, Render, Neon or database copy, nor create/change real users, roles or stock.

This is deliberately labeled **simulated UI verification**, not real permission or backend E2E acceptance. It is not a way to claim 2,938 genuine production PASS without permission-specific accounts. The genuinely confirmed number remains 2,710/2,938 until real role tests pass.

### Why this is useful

The 228 outstanding originals are 224 role-specific cases, 3 cases needing current-account permissions, and 1 synthetic support-session token case. Further production runs cannot satisfy those account differences. Batch 248 runs the **actual original test assertions against the current app's UI** but uses test-only synthetic permissions and responses. Failing UI assertions can then be corrected without any production writes.

## Files — all changed/additions only

1. `.github/workflows/inventory-b248-browser-ui.yml` — GitHub Actions one-click UI simulation, isolated to localhost on the runner
2. `playwright-inventory/scripts/b248-prepare-simulation.mjs` — local, temporary fixture preparation; preserves 9,900 original test bodies/expectations in your repository
3. `playwright-inventory/scripts/b248-summarize.mjs` — precise simulated pass/fail/unrun results, never counted as genuine role PASS
4. `playwright-inventory/playwright.b248-local.config.ts` — exact 228-ID Playwright selection
5. `playwright-inventory/support/b248SimulatedSession.ts` — browser-only synthetic JWT and permission snapshot, with strict API network fence

## Exactly what to do

1. Extract the ZIP into the existing `hotel_inventory_frontend` repository, preserving folders.
2. Commit and push those **five new files**. **Do not remove or replace existing app pages or tests.**
3. GitHub → Actions → **Inventory - B248 remaining 228 browser UI checks (mock identities)** → **Run workflow**.
4. When it ends, download the `B248-BROWSER-UI-RESULTS-NOT-PRODUCTION-ACCEPTANCE` artifact and upload it here.

**No checkboxes, no secrets, no local commands, no new hosting service, no new database.**

## Safety gates

- `PW_BASE_URL` exactly `http://127.0.0.1:5173` (temporary Vite frontend).
- `VITE_API_BASE_URL` exactly `http://127.0.0.1:59999` (a dead local port; no backend running).
- Browser catches API GETs and supplies neutral mock data; original test-owned fixtures can override them.
- Browser denies any unmocked API POST/PATCH/PUT/DELETE. The entire job never contacts a production API.
- Temporary test import replacements are made ONLY inside the GitHub runner; original tests in the repository are not changed.
- All genuine-account and server-side authorization behavior remains **unverified** by this run.

## Verification done before delivery

The 228 original IDs were reconciled against B247; the temporary patch has been applied to the archived suite and preserves the 9,900 original test declarations. JavaScript and TypeScript syntax checks and the YAML parser pass. Browser behavior cannot be confirmed until the GitHub workflow runs.
