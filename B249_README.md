# Inventory Batch 249 — three-case root-cause diagnostic

## Why this package exists
The Batch 248 log confirms 5 simulated UI passes and 223 failures. The same kind of missing button/tab/link appears repeatedly. Before rerunning 228 original tests for another hour, this package inspects three representative cases: `TAPE-013`, `TADM-021`, `TUSR-042`. It prints the actual browser route, visible text, available buttons, permission count and relevant console errors directly into GitHub job logs. It DOES NOT print access tokens or passwords.

## What changes
Two **new** files only:
- `.github/workflows/inventory-b249-three-case-diagnosis.yml`
- `playwright-inventory/scripts/b249-install-diagnostics.mjs`

No existing application code, tests, test assertions, or permission policy is modified. Preparation changes a temporary GitHub checkout only. Requires Batch 248 files already present in repository.

## One exact workflow
1. Extract the ZIP into the existing frontend repository, preserving folders.
2. Commit and push the two new files.
3. GitHub → Actions → **Inventory - B249 3-case UI root cause (no production access)** → **Run workflow** (main).
4. From the completed job, use ⚙ → **Download log archive** and upload that small ZIP here.

## Safety
The entire execution occurs on the existing GitHub Actions runner with Vite localhost `127.0.0.1:5173` and an intentionally dead API port `127.0.0.1:59999`. No real database, production origin, role/account or API writes. Only three existing original test bodies execute. This is diagnostic, NOT acceptance for the remaining 228 real-permission tests.

## Current confirmed count
Real tenant browser acceptance: 2,710 / 2,938 (92.24%). Batch 248 simulated UI: 5 / 228 pass; 223 fail. Neither changes the real accepted count.
