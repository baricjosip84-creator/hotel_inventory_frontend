# Batch 253 — safe simulated-role correction

## Evidence
Batch 248 GitHub run #2 (`logs_127496595140.zip`) ran all 228 simulated browser tests: **177 PASS, 51 FAIL**. These simulated results DO NOT change the real 2710/2938 count.

## Change
Only `playwright-inventory/support/b248SimulatedSession.ts` changes, based on the latest B252 fixture. It models the permissions withheld from restricted test identities, fixes `*_READER` and related simulated role categories, and prevents page-level API-glob interceptors from replacing local SPA HTML with JSON. No original specs, assertions, UI pages, source application permission lists, APIs, Vercel, Render, or production data are modified.

### Safety
The GitHub-only environment uses `http://127.0.0.1:5173` for the frontend and an unreachable `http://127.0.0.1:59999` API. Any unhandled write is rejected. Mock permission names are checked against the application permission catalog on startup to fail closed if a name is wrong.

## Run
1. Extract the ZIP into the existing frontend project root, preserving folders and replacing the matching TS file.
2. Commit/push the changed file.
3. GitHub Actions → **Inventory - B248 remaining 228 browser UI checks (mock identities)** → **Run workflow** → branch **main** → **Run workflow**.
4. From the finished run's `browser-ui` job, use gear → **Download log archive** and upload that small ZIP.

## Status
This is a candidate correction; syntax and static contract checks passed locally, not browser execution. 51 failures still require GitHub verification. The original 228 may include independent app/test fixture divergences; never count simulated PASS as real E2E tenant PASS.
