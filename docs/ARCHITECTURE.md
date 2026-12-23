# ARCHITECTURE

```
             ┌──────────── Omega durable workflow (one per file, per attempt) ─────────────┐
 target repo │ Mapper → Analyst → Typist(Tirion) → Court → Gate(Sonar PR gate) → final      │ → Reporter
  (worktree) └──────────── ledger events (append-only, on disk) + checkpoint.json ────────┘
```

## Roles (as built)

| Role | Kind | Where | Job |
|---|---|---|---|
| **Mapper** | deterministic | `src/mapper.ts` | Reads the target `tsconfig`, builds the file set and direct import graph with the TypeScript pre-processor, computes dependency depth (leaf files first, production source before `test`/`e2e`), counts explicit `any` and suppressions in scope, collects risk signals (`eval`, `new Function`, `Proxy`, `Reflect`, `with`, `__proto__`, `Object.defineProperty`). Queue order: `isTestFile` ↑, depth ↑, stage errors ↓, path ↑. |
| **Memory & Tracing** | `@future-agi/omega-memory` + `@future-agi/omega-sdk` | `src/memory.ts` | Persists accepted exported type signatures (`semantic`) and rejection/flag lessons (`episodic`) in plain-JSON `runs/omega-memory.json` (`FileMemoryStore`), recalls cross-file hints for downstream parent files, and streams `@future-agi/omega-sdk` spans to `runs/omega-traces.jsonl`. |
| **Analyst** | agent step | `src/analyst.ts`, `src/workflow.ts` | Omega `agentStep` with a model from `liveOrScripted`: scripted rules by default (`SCRIPTED`), live model when `OMEGA_LIVE_MODEL` / `OMEGA_LIVE_VERTEX` is set. Prompt = file, attempt, test-file flag, risk signals, up to 40 stage error lines, Omega Memory hints, open Sonar file issues, previous rejection reasons, and up to 80 lines of the file itself (200 characters per line, from the item's base commit). Reply JSON `{plan, risk, verdict, reasons}`; malformed replies fall back to the scripted decision; a live model may never `PROCEED` on a HIGH-risk file. It never edits files. |
| **Typist** | Tirion headless | `src/typist.ts` | `tirion --cd <worktree> --prompt @<promptFile> --mode build --access workspace --prompt-permission-mode allow-and-record --format result-json --ephemeral`. Prompt contains the one target file, the plan, recalled Omega Memory signatures, open Sonar hints, forbidden shortcuts and (on retry) the exact Court/Sonar rejection reasons. Records stdout/stderr logs, whether the file changed, HEAD moves, timeouts. FIXTURE mode replaces it with a scripted file copy labelled `fixture`. |
| **Court** | deterministic | `src/court.ts` | P1 ratchet, P2 emit-equivalence (`ts.transpileModule` with the target's compiler options), P3 tests, P4 anti-cheat, P5 local cyclomatic complexity guard, P6 scope. Writes `receipts/<slug>-a<n>.json`. No LLM. |
| **Gate** | deterministic + Sonar | `src/workflow.ts`, `src/sonar.ts`, `src/git.ts` | Commits the one file on `night-shift/staging` with `Ratchet-Item`/`Ratchet-Receipt` trailers, pushes, opens/updates the staging→main PR through the GitHub API, and polls `/api/qualitygates/project_status?pullRequest=N` together with `/api/project_pull_requests/list`. The gate passes only when Sonar has analyzed the exact pushed commit SHA (`expectedRevision`, read from the PR's analyzed commit), so a cached `"OK"` for an earlier commit is never accepted. `OK` → DONE. `ERROR`/`WARN` → reads `/api/issues/search`, rolls staging back, returns reasons for the next attempt. Timeout/`UNREACHABLE`/push/PR failure → `HELD_SONAR` + rollback. FIXTURE mode commits locally and labels the gate `SKIPPED_FIXTURE`. |
| **Reporter** | deterministic | `src/reporter.ts`, `src/dossier.ts` | Computes facts from ledger, receipts, baseline, heartbeats, git, Omega Memory and SDK traces; renders `morning-report.md` and a single-file interactive Night Court Dossier `.html` (dependency-depth DAG inspector, 4-panel comic recap, Web Speech morning voice briefing) + optional webhook post (`{content, text}` for Discord/Slack). No numbers are model-generated. |

## Durable run and resume

- **Workflow:** `input → analyst (agentStep) → typist (tool) → court (tool) → gate (tool) → final`, created by `defineWorkflow` and run by `AgentWorkflowRunner` with `journal: false` and an `onEvent` handler that saves every `workflow.checkpointed` event to `items/<slug>/a<n>/checkpoint.json` atomically.
- **Files per attempt:** `items/<slug>/a<n>/input.json`, `analysis.json`, `typist.json`, `court.json`, `gate.json`, `checkpoint.json`. Global: `ledger.jsonl`, `heartbeat.log`, `night.log`, `queue.json`, `baseline.json`, `state.json`, `run-meta.json`, `receipts/`, `patches/`, `prompts/`, `tirion/`.
- **Ledger events:** `{ts, runId, itemId, stage, attempt, status, idemKey?, note?, data?}` with `idemKey = sha256(itemId|stage|attempt|baseCommit)`. A stage `done` event is never appended twice for the same key; the receipt id is deterministic as well. A torn last ledger line after `kill -9` is ignored on read.
- **Resume rule (`src/runner.ts`):** on start the runner reads `run-meta.json`; if missing it validates the target (git repo, clean tree), creates `night-shift/staging` from main, computes the baseline (`tsc` without and with the stage flag, the target test suite — red baseline refuses to run) and the queue. If the run is unfinished, `attemptPosition()` decides per item:
  - finished item → skipped;
  - attempt with events and no recorded failure → **resumed**: if a checkpoint exists, `runner.resume(workflow, {input}, {checkpoint})` reruns only nodes after the checkpoint's `nextNodeIds`; the worktree is reset to the item's base commit only when the Typist/Analyst had not finished (otherwise the Typist's edits or the staged commit are kept). A `resumed` event records `{next, superstep, completed}` and is logged as `resumed <file> attempt=<n> from=<next> superstep=<n> kept=<completed>`;
  - no checkpoint yet → the attempt starts fresh from the base commit (analyst/court `done` events still dedupe by idempotency key).
- **Retry:** a rejected attempt resets the worktree to the base commit and writes `reasons.json` for the next attempt; after `maxAttempts` the item becomes `NEEDS_HUMAN`.
- **Termination:** queue exhausted or a budget cap (`maxMinutes`, `maxTirionCalls`). At the end the runner re-runs `tsc --noImplicitAny`, writes `state.json`, marks `run-meta.json` completed, appends the `run done` event and writes the report.

## Git strategy

- `main` (target fork): never written by Ratchet. `audit` A4 fails if any `Ratchet-Item:` commit exists on it.
- `night-shift/staging`: one commit per accepted file. Commit trailer `Ratchet-Item: <file>`, `Ratchet-Receipt: <receiptId>`. A commit for an item is created only if the trailer is absent (idempotent), and a rejected Sonar gate rolls the branch back to the item's base commit and force-pushes it.
- Staging → main pull request: created once and body refreshed from the latest facts. Humans merge in the morning; runtime-flagged patches stay in `runs/patches/` and are listed in "Needs you".

## Ratchet stages

Stage 1 (this hackathon): `noImplicitAny` plus a non-increasing explicit-`any` count in touched files. Later stages (documented, not built): `strictNullChecks`, `strictFunctionTypes`, `useUnknownInCatchVariables`.

## Budgets and safety

Wall-clock cap, Tirion call cap, max attempts per item (default 3), per-Tirion-call timeout, heartbeat every 60 s (default). The crew only pushes `night-shift/staging`; the GitHub token should be limited to the target fork (contents + pull requests write).

## Directory layout

```
src/        types, util, ledger, diff, anticheat, commands, tsc, emit, court, sonar, mapper, memory,
            git, analyst, typist, heartbeat, dossier, reporter, workflow, runner, audit, preflight, config, cli
fixtures/   mini-ts/ (failing fixture repo) and mini-ts-expected/ (scripted edits)
scripts/    verify-fixture-kill.ts
test/       units.test.ts, flow.test.ts, helpers/
docs/       ARCHITECTURE, COURT_SPEC, REPORT_SPEC, RUNBOOK, SONAR_PLAN, BASELINE, SONAR_LOG, DEMO_SCRIPT
runs/       real run artifacts + runs/fixture-demo/ saved fixture evidence
.github/    workflows/ci.yml
```
