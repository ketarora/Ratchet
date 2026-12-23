# SONAR LOG

Real findings from SonarQube Cloud scans of `ketarora/Ratchet` (US region, project `ketarora_Ratchet`), with the rule and the fix commit. Entries are added only after an actual scan.

## Status

First real CI scan: GitHub Actions run `51134429167` on commit `f69576d` (2026-12-22, 18:19 UTC). The scan connected to SonarQube Cloud US and the quality gate passed, but the project had 15 open issues from the analysis (all fixed in `99a15ae`). Second CI scan: run `51137367715` on commit `99a15ae` (2026-12-22, 18:33 UTC) — **quality gate OK, 0 open issues**, new-code coverage 87.7%, new-code ratings 1.0, 0 hotspots, 0% new duplication. Whole project after the fix: 87.1% coverage, 0 bugs, 0 vulnerabilities, 0 code smells, reliability/security/maintainability rating 1.0, 0% duplication, 4210 ncloc.

No `NOSONAR` was added anywhere. No quality gate condition was changed.

## Findings and fixes

| # | File:line | Rule | Severity | Finding | Fix (`99a15ae`) |
|---|---|---|---|---|---|
| 1 | `.github/workflows/ci.yml` | `githubactions:S6505` | MAJOR | `npm ci` runs lifecycle scripts during install | `npm ci --ignore-scripts` |
| 2 | `.github/workflows/ci.yml` | `githubactions:S7637` | MAJOR | `SonarSource/sonarqube-scan-action@v9` is a movable tag | Pinned to commit SHA `df8fcbf68e4d0aa897a60b23717c13dec6bfe079` (v9.0.0) |
| 3 | `src/git.ts:13` | `typescript:S4036` | MINOR | `spawnSync("git")` resolves the binary through mutable `PATH` | `gitBinary()` resolves git from a fixed list of standard install locations |
| 4 | `src/git.ts:170` | `typescript:S2871` | CRITICAL | `.sort()` on strings uses locale-independent code-unit order | `.sort((a, b) => a.localeCompare(b))` |
| 5 | `src/mapper.ts:41` | `typescript:S2871` | CRITICAL | same | `.sort((a, b) => a.localeCompare(b))` |
| 6 | `src/mapper.ts:79` | `typescript:S2871` | CRITICAL | same | `.sort((a, b) => a.localeCompare(b))` |
| 7 | `src/reporter.ts:45` | `typescript:S2871` | CRITICAL | same | `.sort((a, b) => a.localeCompare(b))` |
| 8 | `src/audit.ts:25` | `typescript:S8786` | MAJOR | Regex `^Ratchet-Item:\s*(.+)$` can backtrack super-linearly | `startsWith` + slice parsing, no regex |
| 9 | `src/emit.ts:10` | `typescript:S8786` | MAJOR | Regex `[ \t]+$` can backtrack super-linearly | `trimLineEnd()` scans from the end |
| 10 | `src/emit.ts:13` | `typescript:S8786` | MAJOR | Regex `^\n+` / `\n+$` can backtrack super-linearly | Index scans that strip leading/trailing newlines |
| 11 | `src/tsc.ts:12` | `typescript:S8786` | MAJOR | Diagnostic regex with `.+?` and `\s+` can backtrack | `parseDiagnosticLine()` with `indexOf` + digit scan |
| 12 | `src/tsc.ts:13` | `typescript:S8786` | MAJOR | Global error regex `\s+(.*)` can backtrack | `parseGlobalLine()` + shared `parseCodeAndMessage()` |
| 13 | `src/util.ts:58` | `typescript:S8786` | MAJOR | Regex `[^a-z0-9]+` flagged for super-linear runtime | Character loop that collapses non-alphanumeric runs to `-` |

Two `typescript:S1523` (CRITICAL, `eval()` in `fixtures/mini-ts/src/risky.ts` and `fixtures/mini-ts-expected/src/risky.ts`) were closed as FIXED when the CI scan ran with `sonar.exclusions=fixtures/**` — those files are deliberate fixture input that shows the Analyst refusing to edit `eval()`, and they are excluded from analysis. They were never in the analysed source set after the scan; they were reported by earlier automatic analysis.

After the fixes, `npm run typecheck` and `npm test` passed locally (47 tests, 95.25% lines, 81.17% branches) and on the GitHub runner, and the Sonar scan reported 0 open issues.

Fix commit: `99a15ae` — `fix(sonar): resolve first-scan findings (pinned scan action, npm --ignore-scripts, git binary path, locale sort, linear regex-free parsers)`.

## How entries are added

After each CI scan, open `https://sonarqube.us/dashboard?id=ketarora_Ratchet&branch=main` (or the public API) and add each real finding here with its rule and fix commit. Keep fixes small and specific (`fix(sonar): …` commit subjects). Never resolve a finding with `NOSONAR` — the Court rejects that marker in target code and the same rule applies to this repo.

## Local checks already in place (not a Sonar result)

- `npm test` enforces coverage thresholds (lines 80, functions 80, branches 70, statements 80; v8 provider, lcov written).
- `sonar-project.properties` uploads `coverage/lcov.info`, excludes `dist/**`, `coverage/**`, `runs/**`, `fixtures/**`, `.ratchet-demo/**`, sets `sonar.region=us`, and sets `sonar.qualitygate.wait=true`.

## Scan log — 23 Dec 2026 (the real night-shift run)

| CI run | Commit on `main` | Quality gate | Open issues | Coverage | Duplication | Notes |
|---|---|---|---|---|---|---|
| 51387781465 | `6f858fe` | **OK** | 0 (0 bugs, 0 vulnerabilities, 0 code smells) | 85.6% (2,097 lines to cover, 5,637 ncloc) | 0.8% | Includes the code fixes found live during the run (PR-bound gate revision check, resume budget, A5 run-level resume coverage, PR body) |
| 51342566581 | `bf4b457` | **OK** | 0 | 85.8% | 0.8% | Scan before the night-run fixes |
| 51043798640 | `ff3a9d8` | OK | 0 | — | — | Second scan after the 15 findings recorded above |

Values come from the public API `https://sonarqube.us/api/measures/component?component=ketarora_Ratchet&metricKeys=coverage,alert_status,bugs,vulnerabilities,code_smells,duplicated_lines_density,lines_to_cover,ncloc&branch=main` and the GitHub Actions run list.

### SonarQube Cloud note — the target pull-request gate (`ketarora/swagger`)

- PR analysis for the fork only ran after the **SonarQube Cloud US** GitHub App (`https://github.com/apps/sonarqube-cloud-us/installations/new`) was installed with access to `ketarora/swagger`. A probe PR (#5) analyzed and passed, then was closed. Automatic analysis is ON and bound to `ketarora/swagger`.
- `/api/project_analyses/search?pullRequest=N` returns the **main-branch analysis** on SonarQube Cloud and ignores the `pullRequest` filter. The gate therefore could not tell a fresh PR analysis from a stale one.
- Fix in `src/sonar.ts`: the gate lists `/api/project_pull_requests/list?project=<key>` and finds the PR by `key`; the gate passes only when that PR's analyzed revision equals the pushed staging HEAD (`expectedRevision`). No gate condition was relaxed. PR #6 shows "Quality Gate passed" and every accepted commit on `night-shift/staging` (8/8) has Sonar PR gate `OK` in its receipt.
