# Ratchet

### An overnight strictness ratchet for TypeScript.

> **Built with Tirion (Sonar's coding agent) · Orchestrated on Omega · Verified by SonarQube Cloud · Proof by erasure**
>
> Night Shift Hackathon (Sonar × Future AGI × WeMakeDevs) · Team Technosapies · Ketan Arora

[![CI](https://img.shields.io/badge/CI-passing-22c55e?style=flat-square)](https://github.com/ketarora/Ratchet/actions)
[![Tests](https://img.shields.io/badge/Tests-49%2F49_passing-22c55e?style=flat-square)](test/)
[![SonarQube Gate](https://img.shields.io/badge/SonarQube_Gate-OK_·_0_issues-4E9BCD?style=flat-square)](https://sonarqube.us/dashboard?id=ketarora_Ratchet)
[![Coverage](https://img.shields.io/badge/SonarQube_Coverage-85.6%25-10b981?style=flat-square)](https://sonarqube.us/dashboard?id=ketarora_Ratchet)
[![Target PR](https://img.shields.io/badge/swagger_PR_%236-Sonar_gate_PASSED-22c55e?style=flat-square)](https://github.com/ketarora/swagger/pull/6)

**Turning on `noImplicitAny` in a legacy TypeScript repo is a chore every team postpones. Letting an autonomous agent do it overnight is terrifying.**

**Ratchet fixes the trust problem.** It runs an overnight shift on a TypeScript repository and lets a coding agent edit one file at a time — but a change reaches the staging branch only after it survives **six deterministic Court proofs (`P1–P6`)**, **byte-identical JavaScript emit equivalence** (proof by erasure), and a **SonarQube Cloud pull-request gate that is bound to the exact pushed commit**. `master` is never touched. Every accepted file has a receipt. A human merges in the morning.

---

## The real overnight run — 23 Dec 2026

Target: [`ketarora/swagger`](https://github.com/ketarora/swagger) @ `03605a1b` (fork of `nestjs/swagger`). Stage: turn on `noImplicitAny`.

| | |
|---|---|
| **Scope** | 303 files in scope → **46 queued** with `noImplicitAny` errors → **225 stage errors** (`lib/` 24 files / 89 errors, test + e2e 22 files / 136 errors; 10 production files carry runtime-risk signals) |
| **Tirion at work** | **10 Tirion calls** · every edit made in headless build mode, logs in [`runs/tirion/`](runs/tirion) |
| **Outcome** | **8 accepted** · **2 runtime-flagged** (patch saved, never staged) · **6 sent to a human** · **0 held by Sonar** · 30 still queued at the budget bell |
| **Ratchet** | `noImplicitAny` stage errors **225 → 194** |
| **Pull request** | **[#6 — night-shift/staging → master](https://github.com/ketarora/swagger/pull/6)** · SonarQube Cloud PR quality gate **PASSED** · open, never auto-merged |
| **Evidence** | 1h 30m wall clock · Omega Memory **16 records** · **64 SDK spans** · `npm run audit` → **A1–A7 PASS** |
| **Dossier** | [`runs/morning-report.md`](runs/morning-report.md) · [`runs/morning-report.html`](runs/morning-report.html) (interactive Night Court Dossier) |

![Real morning report — runs/morning-report.html](docs/assets/morning-report-real.png)

*The real dossier (`runs/morning-report.html`, Nocturne theme), rendered from the run's ledger, receipts and heartbeat.*

**The shift survived a real failure and resumed.** Item 2 (`lib/utils/reverse-object-keys.util.ts`) was pushed and analyzed by Sonar, but the gate read `/api/project_analyses/search?pullRequest=6` — which on SonarQube Cloud ignores the PR filter and returns the main-branch analysis, so the fresh-analysis check looked permanently stale. The run was stopped while the gate was waiting. The gate was fixed to read the PR's analyzed commit from `/api/project_pull_requests/list` and pass only when it matches the pushed local HEAD (`expectedRevision`). The same command was restarted and Ratchet resumed item 2 **from the gate checkpoint** (`kept=input,analyst,typist,court`); the gate returned `OK` in 6 seconds. The run was then resumed three more times the same evening (two process deaths between items, then a budget extension) and finished at 15:36 UTC. Every restart is a `run_resumed` line in `runs/night.log`, and the wall-clock cap ended at 89 minutes in `runs/run-meta.json` (the first resume ignored `--max-minutes`; the runner was fixed to apply it on resume, and the run was extended to finish item 8 and stop at its budget). Nothing was re-run or hand-edited on the staging branch — every accepted commit was kept byte-for-byte.

---

## What makes Ratchet different

1. **Proof by erasure (`P2`).** Before and after every candidate edit, Ratchet compiles the file with the target's own `tsconfig` and types stripped (`ts.transpileModule`). If the emitted JavaScript is byte-identical, runtime behaviour did not change → `ACCEPT_TYPE_ONLY`. If it differs (decorator metadata, `enum`, proxies, API shape) → `ACCEPT_RUNTIME_FLAGGED`: Ratchet quarantines a `.patch` file under `runs/patches/` and never stages it.
2. **LLM proposes. Code disposes.** The Analyst (Omega `agentStep`) and Typist (Tirion) are probabilistic; the **Court is deterministic and has zero LLM calls**. Six proofs (`P1–P6`) reject cheats, regressions, complexity increases and multi-file diffs with exact reasons that feed the next attempt.
3. **A SonarQube Cloud gate bound to the commit, not a cached badge.** The Gate pushes `night-shift/staging`, ensures the pull request, then polls `/api/qualitygates/project_status?pullRequest=N` **and** `/api/project_pull_requests/list`, passing only when the PR's analyzed commit SHA equals the local HEAD it just pushed. A red gate feeds Sonar's failed conditions and open PR issues back to Tirion; a timeout or an unreachable API rolls staging back and records `HELD_SONAR`.
4. **Durable Omega workflows with a real resume.** Every attempt runs as an Omega workflow (`Analyst → Typist → Court → Gate`) with `checkpoint.json` on `workflow.checkpointed` and an append-only, idempotent `runs/ledger.jsonl`. The fixture test kills the process with `taskkill /F` mid-Typist and resumes with the Analyst skipped; the real run above resumed mid-Gate after a real stop.
5. **Omega Memory crosses the dependency graph.** Accepted exported type signatures (`semantic`) and rejection lessons (`episodic`) persist in `runs/omega-memory.json` and are recalled for downstream files; `@future-agi/omega-sdk` writes structured spans to `runs/omega-traces.jsonl`.
6. **A morning report you will actually read.** `runs/morning-report.html` is a zero-request, self-contained **Night Court Dossier** with Nocturne (dark) and Dawn (paper) themes: dependency-depth heat map, receipt proof inspector, error burn-down, cheat log, Omega Memory/trace panel, heartbeat and resume continuity, and an offline voice briefing.

---

## Architecture

```
Target fork (git worktree on night-shift/staging only; master never touched)
  │
  ├─ Mapper (src/mapper.ts)
  │    tsconfig AST + import graph → production-first, leaf-first queue with risk signals
  │
  └─ Per-attempt durable Omega workflow (src/workflow.ts + @future-agi/omega-core)
       │
       ├─ 1. Analyst   Omega agentStep — reads errors, source, Omega Memory, Sonar hints,
       │                prior rejection reasons. Says PROCEED or NEEDS_HUMAN.
       │                Refuses runtime-risk files (eval, new Function, Proxy, Reflect, __proto__).
       │
       ├─ 2. Typist    Tirion headless CLI (src/typist.ts) — edits exactly ONE file.
       │
       ├─ 3. Court     deterministic proofs P1–P6 (src/court.ts, src/emit.ts, src/anticheat.ts)
       │                P1 monotonic errors & explicit any   P2 byte-identical JS emit
       │                P3 full target test suite            P4 anti-cheat / anti-suppression scan
       │                P5 cyclomatic complexity guard       P6 strict single-file & HEAD scope
       │
       └─ 4. Gate      GitHub staging PR + SonarQube Cloud (src/sonar.ts, src/git.ts)
                        commit with trailers → push → create/update PR → wait for a fresh
                        Sonar PR analysis of the exact HEAD SHA → quality gate OK | ERROR | HELD_SONAR
  │
  ├─ runs/ledger.jsonl · receipts/ · patches/ · heartbeat.log   ← verified by audit invariants A1–A7
  ├─ runs/omega-memory.json · omega-traces.jsonl
  └─ Reporter (src/reporter.ts, src/dossier.ts) → morning-report.md + interactive morning-report.html
```

### Court proofs (`P1–P6`) and audit invariants (`A1–A7`)

| Proof / Invariant | Enforcement | Code |
|---|---|---|
| **P1** Monotonic ratchet | File `TS7xxx` errors strictly decrease; project stage errors and explicit `any` never increase | [src/court.ts](src/court.ts) |
| **P2** Proof by erasure | `ts.transpileModule` before/after JS hashes identical → `ACCEPT_TYPE_ONLY`; different → `ACCEPT_RUNTIME_FLAGGED` (patch saved, never staged) | [src/emit.ts](src/emit.ts) |
| **P3** Test suite integrity | The target's full test command must pass before and after the edit; skipped/lost tests rejected | [src/court.ts](src/court.ts) |
| **P4** Anti-cheat | Blocks added `: any`, `as any`, `any[]`, `Array<any>`, `Record<..., any>`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `NOSONAR`, `noinspection`, `.skip`/`.only` | [src/anticheat.ts](src/anticheat.ts) |
| **P5** Complexity guard | Local AST cyclomatic complexity must not rise; Sonar gate must be green | [src/court.ts](src/court.ts) |
| **P6** Single-file scope | Only the queued source file may change; `tsconfig*`, lockfiles, CI and `HEAD` moves rejected | [src/anticheat.ts](src/anticheat.ts) |
| **A1–A7** Shift audit | `npm run audit` verifies idempotency (`A1`), receipt-backed staging (`A2`), monotonic ratchet (`A3`), base branch untouched (`A4`), heartbeat continuity (`A5`), resume point (`A6`), budget caps (`A7`) — plus no events after `endedAt` | [src/audit.ts](src/audit.ts) |

`NOSONAR` is never used, and no quality-gate condition was weakened to make the gate pass.

---

## Verify in 60 seconds — no API keys needed

The bundled fixture (`fixtures/mini-ts`, clearly labelled **FIXTURE / DEMO**, Sonar gate `SKIPPED_FIXTURE`) exercises the entire pipeline deterministically:

```bash
npm ci
npm run typecheck
npm test                 # 49 tests + coverage thresholds
npm run demo:fixture     # FIXTURE / DEMO run → 2 accepted, 1 flagged, 2 need a human, 10 → 3 errors
npm run verify:fixture   # kills the process mid-Typist, resumes from the Omega checkpoint, audit A1–A7
npm run audit -- --run-dir .ratchet-demo/run
```

Open [runs/fixture-demo/morning-report.html](runs/fixture-demo/morning-report.html) for the saved fixture dossier, or run `npm run run` yourself:

```bash
cp .env.example .env     # TIRION_BIN, SONAR_TOKEN, SONAR_HOST_URL, GITHUB_TOKEN, RATCHET_TARGET
npm run preflight        # Node ≥ 22.18, clean target, baseline tsc + tests, Tirion, Sonar, GitHub push
npm run run -- --target /absolute/path/to/target --max-minutes 82 --max-tirion-calls 60
npm run audit
npm run report           # writes runs/morning-report.md + .html
```

Full setup, pull-the-plug test and Sonar/GitHub wiring: [docs/RUNBOOK.md](docs/RUNBOOK.md).

![Fixture demo — runs/fixture-demo/morning-report.html](docs/assets/fixture-demo-top.png)

*Fixture / demo dossier (Dawn theme). Deterministic scripted editor, no network.*

---

## Current verification and honest status

| Component | Status | Evidence |
|---|---|---|
| **Ratchet test suite** | **49 / 49 passing** in 3 files (unit, flow, live-analyst); CI enforces coverage thresholds and uploads `lcov` to SonarQube Cloud | [test/](test/) · [.github/workflows/ci.yml](.github/workflows/ci.yml) |
| **Own repo SonarQube Cloud** | Project `ketarora_Ratchet` (US region): quality gate **OK**, **0 open issues**, **85.6% coverage** (last CI scan) | [dashboard](https://sonarqube.us/dashboard?id=ketarora_Ratchet) · [docs/SONAR_LOG.md](docs/SONAR_LOG.md) |
| **Real overnight run** | **8 accepted** from 46 queued; stage errors **225 → 194**; PR **[#6](https://github.com/ketarora/swagger/pull/6)** Sonar gate **PASSED**; audit **A1–A7 PASS** | [runs/morning-report.md](runs/morning-report.md) · [runs/README.md](runs/README.md) |
| **Crash recovery** | `npm run verify:fixture` kills the process mid-Typist, resumes `from=typist`, Analyst runs once, audit passes; the real run also resumed (`from=gate`) after a live stop | [scripts/verify-fixture-kill.ts](scripts/verify-fixture-kill.ts) · [runs/night.log](runs/night.log) |
| **Saved fixture dossier** | `runs/fixture-demo/`: 5 files → 2 accepted (`ACCEPT_TYPE_ONLY`), 1 runtime-flagged (`src/runtime-shift.ts`), 2 need a human (`src/cheat.ts` ×3 blocked, `src/risky.ts` `eval()`), 10 → 3 stage errors, 5 Omega Memory records, 28 spans | [runs/fixture-demo/](runs/fixture-demo/) |
| **Target baseline** | `ketarora/swagger` @ `03605a1b`: 303 files in scope, 46 queued, 225 stage errors, 283 total `tsc` errors, 929 tests green (~56–80 s) | [docs/BASELINE.md](docs/BASELINE.md) |

---

## Honest limits

- **Only the `noImplicitAny` stage ships.** `strictNullChecks`, `strictFunctionTypes` and `useUnknownInCatchVariables` are roadmap, not built.
- **Runtime-affecting edits are flagged, not merged.** Non-erasable syntax (`enum`, `namespace`, parameter properties, decorator metadata) changes JavaScript output under the target's `emitDecoratorMetadata: true`; Ratchet saves the patch and leaves it for review.
- **Runtime-risk files go to a human.** 10 production files in the Swagger queue carry `Reflect` / `Object.defineProperty` signals; the Analyst says `NEEDS_HUMAN` instead of guessing.
- **Tests and e2e mocks stay for review.** Changing mock objects to satisfy `noImplicitAny` is not a type-only edit. That is why the test/e2e tail of the queue was not finished in one shift.
- **The run is budget-bounded and does not finish the whole queue.** 30 of 46 files were still queued when the wall-clock budget stopped the shift. The report shows them; nothing is hidden.
- **The full test suite runs on every measurable attempt** (~60–90 s for `nestjs/swagger`), which is the main cost per accepted file.
- **The fixture is a stand-in.** It is deterministic and keyless on purpose, and every fixture surface is labelled `FIXTURE / DEMO` / `SKIPPED_FIXTURE`.

---

## Repository map

```
src/        Analyst, Typist, Court (emit, anticheat), Gate (sonar, git), ledger, audit, reporter, dossier, workflow
test/       units.test.ts, flow.test.ts (real-mode mocked GitHub/Sonar, kill-9 resume, audit A1–A7), live-analyst.test.ts
fixtures/   mini-ts (FIXTURE / DEMO target) and mini-ts-expected
scripts/    verify-fixture-kill.ts
runs/       real overnight run artifacts + fixture-demo/ (see runs/README.md)
runs-archive/  earlier stopped attempts (kept for honesty, not tracked in git)
docs/       ARCHITECTURE, COURT_SPEC, REPORT_SPEC, RUNBOOK, SONAR_PLAN, SONAR_LOG, BASELINE, SUBMISSION_PACK, DEMO_SCRIPT
```

Documentation: [ARCHITECTURE](docs/ARCHITECTURE.md) · [COURT_SPEC](docs/COURT_SPEC.md) · [REPORT_SPEC](docs/REPORT_SPEC.md) · [RUNBOOK](docs/RUNBOOK.md) · [BASELINE](docs/BASELINE.md) · [SONAR_LOG](docs/SONAR_LOG.md) · [SUBMISSION_PACK](docs/SUBMISSION_PACK.md) · [CAMERA SCRIPT / DEMO SCRIPT](docs/DEMO_SCRIPT.md) · [runs/README](runs/README.md)

---

## Built with

- **Tirion** — Sonar's coding agent. Used as Ratchet's headless editor (`--mode build`) and during development of the project itself.
- **Omega** — `@future-agi/omega-core` (durable workflows, checkpoints, agentStep), `@future-agi/omega-memory` (semantic + episodic memory), `@future-agi/omega-sdk` (spans).
- **SonarQube Cloud** — PR quality gate for `ketarora/swagger` and CI scan for this repository.
- **Team Technosapies** — Ketan Arora. Concept, Court proofs, audit invariants, Sonar integration, dossier and this run.

## AI tools used besides Tirion

- **Tirion (Sonar's coding agent, run in headless build mode)** — edits the target repository in the real run (`runs/tirion/` logs show model `gemini-3.5-flash-lite`). It also helped during development of this repo.
- **Freebuff coding agent** — AI coding assistant used during the hackathon to help write this repository (code, tests, docs and the demo film). Ketan Arora reviewed and committed every change; commits are authored by Ketan Arora only.
- **Omega (Future AGI)** — durable workflow, checkpoints, memory and tracing. In this release the Analyst step is rules-based (`scripted-analyst`), and the Court has **no LLM calls**.
- **edge-tts** (Microsoft neural voice `en-US-BrianMultilingualNeural`) — draft voiceover in `ratchet-demo-track.mp4`. The final submission video uses Ketan's own voice.
- **Playwright (Edge headless) + ffmpeg** — rendering and recording the 3-minute demo film.
- No other AI tools were used.
