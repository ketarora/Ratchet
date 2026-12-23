# runs/ — what the night shift writes

Everything here is produced by `npm run run` (or `npm run demo:fixture` for `.ratchet-demo/`). These files are evidence: do not hand-edit them.

## Files

| Path | Written by | Meaning |
|---|---|---|
| `run-meta.json` | runner | run id, mode (`real`/`fixture`), target path + label, stage, limits, `startedAt`/`endedAt`, `completed`, `sonarGate`, test command, tsconfig, analyst model label, Tirion binary, base/staging branch names. |
| `baseline.json` | runner (fresh start) | files in scope, queued files, baseline `tsc` errors, stage errors, explicit-`any` and suppression counts in scope, baseline test result. |
| `queue.json` | mapper | leaf-first work queue: per file `{id, file, stageErrors, depth, imports, errorLines, riskSignals, isTestFile}`. |
| `state.json` | runner | project stage errors and per-file stage errors after the last accepted change / at the end. |
| `ledger.jsonl` | every stage | append-only events `{ts, runId, itemId, stage, attempt, status, idemKey?, note?, data?}`. Stages: `run`, `attempt`, `analyst`, `typist`, `court`, `gate`, `item`. Truncated last line after `kill -9` is ignored on read. |
| `heartbeat.log` | runner | one `ts alive item=<file>` line per heartbeat interval (60 s in a real run). Gaps > 3× interval must be covered by a recorded resume (audit A5). |
| `night.log` | runner | timestamped human-readable steps (`item_start`, `resumed`, `item_done`, `attempt_rejected`, `item_flagged`, `item_needs_human`, `item_held_sonar`, `budget_stop`, `run_finished`, …). |
| `items/<slug>/a<n>/input.json` | runner | attempt input `{itemId, attempt, baseSha, analystPrompt}`. |
| `items/<slug>/a<n>/analysis.json` | Analyst step | `{plan, risk, verdict, reasons, source}` (`source`: `scripted` or `live`). |
| `items/<slug>/a<n>/typist.json` | Typist step | provider (`tirion`/`fixture`), exit code, duration, `changed`, `timedOut`, optional note, stdout/stderr log paths. |
| `items/<slug>/a<n>/court.json` | Court | verdict, reasons, cheat findings, receipt id. |
| `items/<slug>/a<n>/gate.json` | Gate | outcome (`DONE`/`FLAGGED`/`NEEDS_HUMAN`/`HELD_SONAR`/`REJECT`), reasons, gate/Sonar status, PR number/url. |
| `items/<slug>/a<n>/checkpoint.json` | Omega `onEvent` | last `workflow.checkpointed` checkpoint (`nextNodeIds`, `superstep`, `completedNodeIds`, …), used by `runner.resume`. |
| `items/<slug>/a<n>/reasons.json` | runner | rejection reasons handed to the next attempt. |
| `receipts/<slug>-a<n>.json` | Court (+ Gate updates sonar fields) | the deterministic receipt: verdict, hashes, emit-equivalence, tsc/any/complexity metrics, cheat list, tests, Sonar gate, typist/analyst info, patch path. |
| `patches/<slug>-a<n>.patch` | Court | diff of a runtime-flagged change (never auto-staged). |
| `prompts/<slug>-a<n>.md`, `tirion/<slug>-a<n>.{stdout,stderr}.log` | Typist (real mode) | exact prompt handed to Tirion and its captured output. |
| `morning-report.md`, `morning-report.html` | Reporter | facts computed from the files above; the HTML dashboard is a single self-contained file. |

## This repo

- `runs/fixture-demo/` — a saved **FIXTURE / DEMO** run (`npm run verify:fixture`): scripted typist, Sonar gate labelled `SKIPPED_FIXTURE`, produced to show the artifact format. It is **not** a real night shift. Audit it with `npm run audit -- --run-dir runs/fixture-demo` (git trailer checks are skipped because the demo target is not committed).
- The **real** overnight run on `ketarora/swagger` lives in this folder; its record is below.

### Real run record — 23 Dec 2026 (this `runs/` folder)

- Target fork: `ketarora/swagger` @ base `03605a1b4ca621696e0705ae4096d28e243c90ac` (fork of `nestjs/swagger`)
- Runner clock (IST, from `run-meta.json`): started 23 Dec 19:36 IST, ended 23 Dec 21:06 IST
- Duration / Tirion calls: **1h 30m** wall clock (cap 89 min) / **10** Tirion calls (cap 60)
- Scope: 46 queued files (303 in scope), 225 `noImplicitAny` stage errors at baseline, 929 target tests green
- Result: stage errors **225 → 194**, **8 accepted**, 2 runtime-flagged, 6 needs human, 0 held by Sonar, 30 still queued at the budget stop
- Staging PR: **[#6 https://github.com/ketarora/swagger/pull/6](https://github.com/ketarora/swagger/pull/6)** · SonarQube Cloud PR quality gate: **PASSED** (the PR is open; the crew never merges)
- Audit: `npm run audit` → **AUDIT PASS (A1–A7)**
- Memory & traces: 16 Omega Memory records, 64 SDK spans

**Stops and resumes on 23 Dec:** the run was first stopped while item 2 was waiting in the gate, after discovering that Sonar's `/api/project_analyses/search?pullRequest=N` returns the main-branch analysis for every PR. The gate was fixed to require the PR's analyzed commit SHA to match the pushed HEAD (`expectedRevision`, read from `/api/project_pull_requests/list`). The same command was restarted and Ratchet resumed item 2 **from=gate** (Analyst, Typist, Court kept) and passed in 6 seconds. Later the process died twice between items (the tool session that hosted it timed out) and the run was resumed each time from the ledger; a final resume with an explicit `--max-minutes 89` extended the budget, finished item 8 and stopped at the cap. The first resume ignored `--max-minutes` because resume kept the stored cap (60 min); `src/runner.ts` was fixed to apply an explicit `--max-minutes` on resume and persist it in `run-meta.json`. A5 counts a `run`-level resume record when no attempt was in flight. Every restart and its resume point is in `night.log` / `ledger.jsonl`.

**Accepted files on `night-shift/staging`:**

| File | Errors | Receipt | Emit |
| --- | --- | --- | --- |
| `lib/extra/swagger-shim.ts` | 1 → 0 | `6dbcdfb15ac813ad` | byte-identical |
| `lib/utils/reverse-object-keys.util.ts` | 1 → 0 | `7ec63853a4f15a49` | byte-identical |
| `lib/plugin/merge-options.ts` | 1 → 0 | `9ad50958415bd6cc` | byte-identical |
| `lib/plugin/utils/plugin-utils.ts` | 3 → 0 | `83a51260d7bd5c0c` | byte-identical |
| `lib/plugin/utils/ast-utils.ts` | 3 → 0 | `ee832f6d995c4bb9` | byte-identical |
| `lib/plugin/visitors/model-class.visitor.ts` | 17 → 0 | `c8efe51bb540e3ec` | byte-identical |
| `lib/plugin/visitors/controller-class.visitor.ts` | 2 → 0 | `c934f7154b29fe3d` | byte-identical |
| `lib/type-helpers/deep-partial-type.helper.ts` | 3 → 0 | `1ded5af0851b1eb0` | byte-identical |

**Runtime-flagged (patch quarantined in `runs/patches/`, never staged):**

- `lib/utils/enum.utils.ts` — runtime-affecting: emitted JavaScript differs from the original
- `lib/document-builder.ts` — runtime-affecting: emitted JavaScript differs from the original

Numbers above are computed from `runs/ledger.jsonl`, `runs/receipts/` and `runs/morning-report.md`. Earlier stopped attempts before this run are kept outside git in `runs-archive/` (see the repo `.gitignore`).
