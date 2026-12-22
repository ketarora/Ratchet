# SONAR PLAN

**Rule:** Sonar runs on real code from the first push; the event's gate is never weakened and `NOSONAR` is never added. `NOSONAR` is a Court-level reject.

## Status

| Item | Status |
|---|---|
| `sonar-project.properties`, `sonar.javascript.lcov.reportPaths=coverage/lcov.info`, `sonar.qualitygate.wait=true` | In repo. |
| `vitest` coverage (v8 → text + lcov), thresholds lines 80 / functions 80 / branches 70 / statements 80 | Passing locally (95.2% lines, 81.4% branches, 47 tests). |
| CI workflow `.github/workflows/ci.yml` (checkout v7, setup-node v7 Node 22.18, `npm ci --ignore-scripts`, typecheck, `npm test`, `sonarqube-scan-action` pinned to v9.0.0 commit `df8fcbf`, `SONAR_REGION=us`, `SONAR_TOKEN` secret) | **Executed and green.** Run `51137367715` on `99a15ae`: install, typecheck, 47 tests, SonarQube Cloud (US) scan all pass; quality gate **OK**; 0 open issues. |
| SonarQube Cloud projects | `ketarora_Ratchet` (own project, US region, CI-based analysis; Automatic Analysis off) and `ketarora_swagger` (target fork, Automatic Analysis on; base branch `master`). |
| `docs/SONAR_LOG.md` | Populated from the real scans: 15 first-scan findings, all fixed in `99a15ae`; second scan clean. |

## Own project (`ketarora/Ratchet`)

1. Push `main` → CI runs tests with coverage, then the Sonar scanner with `sonar.qualitygate.wait=true`. The job fails if the Sonar way gate fails.
2. Add a GitHub branch protection rule on `main` requiring the `test-and-scan` check once the first run succeeds.
3. Keep new-code coverage high: every change ships with tests (see `test/`).
4. Record real findings in `docs/SONAR_LOG.md` (finding, rule, fix commit). None are invented.

## Target fork (`ketarora/swagger`)

1. Import the fork into SonarQube Cloud (US region, `https://sonarqube.us`); set project key `ketarora_swagger`; keep Automatic Analysis on.
2. Free plan: pull-request analysis works only for PRs whose base is the default branch. `ketarora/swagger` uses `master`, so set `RATCHET_BASE_BRANCH=master`; Ratchet's staging PR is `night-shift/staging → master`, so PR analysis applies.
3. Runtime uses by the crew:
   - **Gate:** after each Court-accepted change is pushed to staging, Ratchet creates/updates the PR and polls `GET /api/qualitygates/project_status?projectKey=ketarora_swagger&pullRequest=<n>` until `OK`, `ERROR/WARN`, or timeout.
   - **Feedback:** on `ERROR/WARN`, up to 8 PR issues from `GET /api/issues/search` plus failed condition lines are appended to the rejection reasons given to the Typist on the next attempt (max `RATCHET_MAX_ATTEMPTS`, default 3).
   - **Rollback:** the staged commit is rolled back from staging (and force-pushed with lease) so only green commits remain.
   - **Timeout/unreachable:** `HELD_SONAR` + rollback; never treated as pass.
   - **Hotspots:** if a PR creates a security hotspot, the gate's "Security Hotspots Reviewed on New Code" condition stays red until a human reviews it in SonarQube Cloud; if that does not happen before the timeout the item ends `HELD_SONAR` and is listed under "Needs you". Reviewing a hotspot is a human action, not something Ratchet automates.
4. Rate limits / token scopes: use a SonarQube Cloud user token in `.env` only.

## Expectations to manage

- Analysis is asynchronous; Ratchet polls every `RATCHET_SONAR_POLL_MS` (default 10 s) up to `RATCHET_SONAR_TIMEOUT_MS` (default 8 min).
- The target PR imports no coverage (only Ratchet's own repo uploads lcov), so the coverage-on-new-code condition is skipped by SonarQube Cloud; PRs with fewer than 20 changed lines skip coverage/duplication conditions. Ratings, issues and hotspots still apply.
- No custom quality gate or profile exists on the Free plan; Sonar way is used as is.
