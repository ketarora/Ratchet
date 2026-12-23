# Ratchet — Autonomous Overnight Strictness Ratchet for TypeScript

> **Built with Tirion · Orchestrated on Omega · Verified by SonarQube Cloud & Cryptographic Proof by Erasure**  
> *Night Shift Hackathon (Sonar × Future AGI × WeMakeDevs) · Team Technosapies · Ketan Arora*

[![TypeScript 6.0](https://img.shields.io/badge/TypeScript-6.0.3_strict-3178C6?style=flat-square)](tsconfig.json)
[![Node 22.18+](https://img.shields.io/badge/Node-%3E%3D22.18-339933?style=flat-square)](package.json)
[![Tests](https://img.shields.io/badge/Tests-49%2F49_passing-22c55e?style=flat-square)](test/)
[![Coverage](https://img.shields.io/badge/Line_Coverage-95.63%25-10b981?style=flat-square)](vitest.config.ts)
[![SonarQube Quality Gate](https://img.shields.io/badge/SonarQube_Gate-OK_(0_Issues)-4E9BCD?style=flat-square)](docs/SONAR_LOG.md)

**Turning on `noImplicitAny` in a legacy TypeScript codebase is a chore every engineering team puts off for months. Leaving an autonomous AI agent alone on it overnight is terrifying.**

**Ratchet solves the trust problem.** It runs an overnight multi-agent shift on a TypeScript repository (`nestjs/swagger` fork: `ketarora/swagger`) where every candidate fix must survive **six deterministic Court proofs (`P1–P6`)**, **byte-identical JS emit equivalence**, and an **analysis-synced SonarQube Cloud pull-request quality gate** before touching a crew-owned `night-shift/staging` branch. `main`/`master` is never touched.

---

## Why Ratchet Stands Out

1. **Proof by Erasure (`ts.transpileModule` Emit Equivalence):** Before and after each candidate edit, Ratchet transpiles the file using the target repo's own `tsconfig` options with types stripped. Byte-identical JavaScript output proves **zero runtime behaviour change** (`ACCEPT_TYPE_ONLY`). Any runtime emit difference (`ACCEPT_RUNTIME_FLAGGED`) automatically quarantines a `.patch` file under `runs/patches/` and refuses to stage it.
2. **True Crash-Safe Resume (`kill -9` / Process-Tree Tested):** Every attempt executes as a durable `@future-agi/omega-core` workflow (`Analyst → Typist → Court → Gate`), persisting `checkpoint.json` on `workflow.checkpointed` and idempotent `sha256(item|stage|attempt|base)` events in `runs/ledger.jsonl`. Killing the process mid-Tirion resumes from `from=typist` without repeating finished steps.
3. **Cross-DAG Learning via `@future-agi/omega-memory` + `@future-agi/omega-sdk`:** Ratchet sorts production files (`lib/`) ahead of `test`/`e2e` and leaf-first along the TypeScript import DAG. Accepted exported type signatures (`semantic`) and Court/Sonar rejection lessons (`episodic`) persist in `runs/omega-memory.json` and feed directly into downstream parent files, while `@future-agi/omega-sdk` streams structured trace spans to `runs/omega-traces.jsonl`.
4. **Analysis-Key Synced SonarQube PR Gate:** On cumulative staging PRs (`night-shift/staging → master`), Ratchet snapshots `/api/project_analyses/search` *before* pushing commit #2+ so it never falsely accepts a stale cached `"OK"` from an earlier commit. Failed Sonar conditions and PR issues feed straight back to Tirion for retry; timeouts (`HELD_SONAR`) roll back cleanly.
5. **Interactive "Night Court Dossier" (`runs/morning-report.html`):** A zero-external-request HTML dashboard featuring **Nocturne** (dark command center) and **Dawn** (editorial paper) themes, an SVG error burn-down gauge, an interactive split-pane **Dependency-Depth DAG** with Bezier edges and live Receipt Proof Inspector, a **4-panel vector Night Shift Chronicle comic strip**, **Night Court Cheat Mugshots**, an SVG **Heartbeat & Resume Continuity ribbon**, and an offline **Web Speech API Morning Voice Briefing**.

---

## Architecture

```
Target Fork (git worktree, night-shift/staging only; master/main untouched)
  │
  ├─ Mapper (src/mapper.ts)
  │    tsconfig AST + direct import graph → production-first, leaf-first DAG queue
  │
  └─ Per-Attempt Durable Omega Workflow (src/workflow.ts + @future-agi/omega-core)
       │
       ├─ 1. Analyst (Omega agentStep — live OMEGA_LIVE_MODEL or scripted fallback)
       │      Reads stage errors + source excerpt + Omega Memory + open Sonar issues
       │      Refuses HIGH-risk files (eval, Proxy, Reflect, __proto__, etc.) → NEEDS_HUMAN
       │
       ├─ 2. Typist (Tirion headless CLI — src/typist.ts)
       │      Edits exactly ONE file with explicit plan, memory hints & prior rejection reasons
       │
       ├─ 3. Court (Deterministic proofs P1–P6 — src/court.ts, ZERO LLM)
       │      P1 Monotonic errors & explicit `any` | P2 JS emit equivalence
       │      P3 Full target test suite            | P4 Anti-cheat / anti-suppression scan
       │      P5 Cyclomatic complexity guard        | P6 Strict single-file & HEAD scope
       │
       └─ 4. Gate (GitHub staging PR + SonarQube Cloud — src/sonar.ts, src/git.ts)
              Snapshot prior analysisKey → commit with trailers → push → PR
              Poll quality gate until fresh analysis OK | ERROR (feedback+rollback) | HELD_SONAR
  │
  ├─ runs/ledger.jsonl + heartbeat.log       (verified by 7 audit invariants A1–A7)
  ├─ runs/omega-memory.json + omega-traces.jsonl
  └─ Reporter (src/reporter.ts + src/dossier.ts) → morning-report.md + interactive .html
```

---

## Current Verification & Honest Status

| Component | Status (Verified) | Evidence |
|---|---|---|
| **Automated Test Suite** | **49 / 49 passing** (3 files): **95.63%** lines, **95.65%** functions, **81.00%** branches, **93.33%** statements | [test/units.test.ts](test/units.test.ts), [test/flow.test.ts](test/flow.test.ts), [test/live-analyst.test.ts](test/live-analyst.test.ts) |
| **Crash Recovery (`kill -9`)** | **Passing on Windows & Linux** (`npm run verify:fixture`): kills mid-Typist, resumes `from=typist`, Analyst runs once, `A1–A7` pass | [scripts/verify-fixture-kill.ts](scripts/verify-fixture-kill.ts) |
| **Own Repo SonarQube CI** | Workflow [.github/workflows/ci.yml](.github/workflows/ci.yml) runs `typecheck`, `npm test`, and SonarQube Cloud US (`ketarora_Ratchet`, `qualitygate.wait=true`). Latest recorded CI scan (`99a15ae`): **OK, 0 open issues, 87.1% coverage, 1.0 ratings** | [docs/SONAR_LOG.md](docs/SONAR_LOG.md) |
| **Saved Fixture Dossier** | **Verified & Committed** in `runs/fixture-demo/`: 5 files → 2 accepted (`ACCEPT_TYPE_ONLY`), 1 runtime-flagged (`src/runtime-shift.ts`), 2 need human (`src/cheat.ts` ×3 blocked, `src/risky.ts` `eval()`), 5 Omega Memory records, 28 SDK spans | [runs/fixture-demo/](runs/fixture-demo/) |
| **Target Fork Baseline** | `ketarora/swagger` (fork of `nestjs/swagger`): 927 tests pass (~1m 09s locally), 283 baseline `tsc` errors (test/e2e), **225 `TS7xxx` stage errors across 46 files** | [docs/BASELINE.md](docs/BASELINE.md) |
| **Real Overnight Run** | Ready to execute on `ketarora/swagger` (`runs/` populated after the live 6+ hour shift completes) | [docs/RUNBOOK.md](docs/RUNBOOK.md) |

---

## Deterministic Court Proofs (`P1–P6`) & Audit Invariants (`A1–A7`)

| Proof / Invariant | Enforcement | Code |
|---|---|---|
| **P1** Monotonic Ratchet | File `TS7xxx` errors strictly decrease; project stage errors & explicit `any` never increase | [src/court.ts](src/court.ts) |
| **P2** Proof by Erasure | `ts.transpileModule` before/after JS identical → `ACCEPT_TYPE_ONLY`; differs → `ACCEPT_RUNTIME_FLAGGED` (patch saved, never staged) | [src/emit.ts](src/emit.ts) |
| **P3** Test Suite Integrity | Full baseline & post-edit target test command must pass (no skipped tests or lost assertions) | [src/court.ts](src/court.ts) |
| **P4** Anti-Cheat Scanner | Blocks added `: any`, `as any`, `any[]`, `Array<any>`, `Record<..., any>`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `NOSONAR`, `noinspection`, `.skip`/`.only` | [src/anticheat.ts](src/anticheat.ts) |
| **P5** Complexity + Sonar | Local AST cyclomatic complexity must not rise; PR gate requires fresh Sonar analysis `OK` | [src/sonar.ts](src/sonar.ts) |
| **P6** Single-File Scope | Only the queued `.ts`/`.tsx` source file may change; `tsconfig*`, lockfiles, CI & `HEAD` moves rejected | [src/anticheat.ts](src/anticheat.ts) |
| **A1–A7** Shift Audit | `npm run audit` verifies idempotency (`A1`), receipt-backed staging (`A2`), monotonic ratchet (`A3`), `main` untouched (`A4`), heartbeat continuity (`A5`), resume point (`A6`), and budget caps (`A7`) | [src/audit.ts](src/audit.ts) |

---

## Quick Start (Verify in 60 Seconds — No API Keys Required)

```bash
npm ci
npm run typecheck
npm test                # 49 tests + v8 coverage thresholds
npm run demo:fixture    # FIXTURE/DEMO run on fixtures/mini-ts
npm run verify:fixture  # Real process-tree kill mid-Typist + Omega checkpoint resume
npm run audit -- --run-dir .ratchet-demo/run
```

Open `.ratchet-demo/run/morning-report.html` (or [runs/fixture-demo/morning-report.html](runs/fixture-demo/morning-report.html)) in any browser to explore the interactive **Night Court Dossier**.

## Running a Real Night Shift

See [docs/RUNBOOK.md](docs/RUNBOOK.md) for full Windows/Linux/macOS instructions:

```bash
cp .env.example .env    # Configure RATCHET_TARGET, TIRION_BIN, SONAR_TOKEN, GITHUB_TOKEN, optional OMEGA_LIVE_MODEL
npm run preflight       # Verifies Node >=22.18, clean target git tree, baseline tsc & tests, Tirion, Sonar US, GitHub push
npm run run -- --target /absolute/path/to/swagger
npm run audit
npm run report
```

---

## Honest Limits

- **Erasable TypeScript syntax only:** Non-erasable transforms (`enum`, `namespace`, parameter properties, `emitDecoratorMetadata`) alter JS output; Court classifies them safely as `ACCEPT_RUNTIME_FLAGGED` and never auto-stages them.
- **Test/e2e mocks:** `noImplicitAny` errors inside `test/` and `e2e/` often require changing runtime mock objects; Ratchet queues production `lib/` files first and routes risky/runtime-heavy test files to `NEEDS_HUMAN` or `FLAGGED`.
- **Full suite execution:** Court runs the target's full test command on every measurable attempt (~88 s on `nestjs/swagger`) rather than trusting partial mocks.
- **Scope:** Stage 1 (`noImplicitAny`) is implemented and battle-tested; `strictNullChecks`, `strictFunctionTypes`, and `useUnknownInCatchVariables` are documented roadmap stages.

---

## Documentation Index

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Role map, Omega workflow, Memory/Trace persistence, Git strategy
- [docs/COURT_SPEC.md](docs/COURT_SPEC.md) — Full `P1–P6` specification & deterministic receipt schema
- [docs/REPORT_SPEC.md](docs/REPORT_SPEC.md) — Morning Report & interactive Night Court Dossier spec
- [docs/RUNBOOK.md](docs/RUNBOOK.md) — Step-by-step setup, launch, pull-the-plug test & submission runbook
- [docs/SONAR_PLAN.md](docs/SONAR_PLAN.md) & [docs/SONAR_LOG.md](docs/SONAR_LOG.md) — SonarQube Cloud US setup & real findings fixed
- [docs/BASELINE.md](docs/BASELINE.md) — `nestjs/swagger` & fixture baseline measurements
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) & [docs/SUBMISSION_PACK.md](docs/SUBMISSION_PACK.md) — Video shot list & launch posts
- [runs/README.md](runs/README.md) — Artifact directory dictionary

---

## Credits & Engineering Ownership

- **Concept & Architecture:** Ketan Arora (`Team Technosapies`) — target selection & baseline profiling (`nestjs/swagger`), Court `P1–P6` invariants, `A1–A7` audit guarantees, and budget/rollback design.
- **Tools:** Built and polished using **Tirion** (Sonar's coding agent — both as Ratchet's runtime editor and in-repo sessions), **Omega** (`@future-agi/omega-core` durable workflows/checkpoints, `@future-agi/omega-memory` snapshot recall, `@future-agi/omega-sdk` tracing), and **SonarQube Cloud** (own CI quality gate + target PR gate), with initial scaffolding from Claude's `ratchet-kit` / Freebuff and final UI/UX, Windows compatibility, memory wiring, and Sonar sync crafted in Antigravity.
