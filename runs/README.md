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
- The **real** overnight run on the target fork will be committed here as `runs/` (ledger, heartbeat, receipts, patches, report, night log) with its commit SHA, start time and headline numbers noted below. Until then this file makes no claim about a real run.

### Real run record (to fill after the run)

- Target fork: `ketarora/swagger` @ commit `<sha>`
- Started / ended (IST):
- Duration / Tirion calls used:
- Result: stage errors `<X> → <Y>`, accepted `<n>`, runtime-flagged `<n>`, needs human `<n>`, held by Sonar `<n>`
- Staging PR:
- SonarQube Cloud PR gate result:
- Audit: `npm run audit` → `AUDIT PASS (A1–A7)`
