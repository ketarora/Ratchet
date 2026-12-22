# Ratchet — an overnight strictness ratchet for TypeScript

> Night Shift (Sonar × Future AGI × WeMakeDevs) · Team Technosapies · Ketan Arora

**Built with Tirion, run on Omega, checked by SonarQube.**

Ratchet runs a night shift on a TypeScript repository: every queued file is handed to an Omega workflow
(Analyst → Typist on Tirion → Court → SonarQube gate). A change is committed to a staging branch only if it
removes `noImplicitAny` errors **and proves** it is type-only, test-clean, cheat-free and Sonar-green. The crew
never commits to `main`; a human merges the staging pull request in the morning.

## What is real right now (honest status)

| Piece | Status |
|---|---|
| Fixture/demo pipeline (`npm run demo:fixture`) | **Working and tested.** 5 fixture files → 2 accepted (`ACCEPT_TYPE_ONLY`), 1 runtime-flagged, 2 need a human (cheat ×3, eval risk). Labelled `FIXTURE / DEMO MODE` everywhere. |
| Automated tests | `npm test` → 47 tests in 3 files, coverage gates pass (95.2% lines, 81.4% branches). Includes real `git`, real `tsc`, a `kill -9` + resume test, real-mode Sonar gate tests with mocked GitHub/Sonar HTTP (green; red → feedback → retry → green; timeout → `HELD_SONAR` + rollback) and the live Omega Analyst path against a local OpenAI-compatible mock server. |
| Tier-1 kill -9 resume | `npm run verify:fixture` kills the whole process during the Typist step, resumes from the Omega checkpoint (`from=typist`), Analyst runs once, `npm run audit` passes A1–A7. |
| Omega workflow | One durable workflow per file (Analyst agent step → Typist tool → Court tool → Gate tool → final), `checkpoint.json` saved on every `workflow.checkpointed` event, resumed with `runner.resume(...)`. |
| SonarQube own project (CI) | Workflow `.github/workflows/ci.yml` runs on push to `main`, pull requests and manual dispatch: `npm ci --ignore-scripts`, `typecheck`, `npm test` (47 tests), then a SonarQube Cloud (US region) scan with tests + lcov and `sonar.qualitygate.wait=true` for project `ketarora_Ratchet`. **Green** on run `51137367715` (`99a15ae`): all steps pass, quality gate **OK**, 0 open issues (new-code coverage 87.7%, ratings 1.0; whole project 87.1% coverage, 0 bugs, 0 vulnerabilities, 0 code smells). The 15 findings from the first successful scan are fixed in `99a15ae` — see [docs/SONAR_LOG.md](docs/SONAR_LOG.md). |
| Real overnight run on the fork | **Not run yet from this workspace.** It needs a Tirion login, a SonarQube Cloud token and a GitHub token on Ketan's laptop; steps are in [docs/RUNBOOK.md](docs/RUNBOOK.md). Results will be added to `runs/` after the run. |
| Target fork | `ketarora/swagger` (fork of `nestjs/swagger`). Baseline measured locally: 927 tests pass in ~88 s; `tsc --noEmit` 283 errors (all in test/e2e); with `--noImplicitAny` 508 total, **223 TS7xxx stage errors across 46 files** (lib 91, test+e2e 132). See [docs/BASELINE.md](docs/BASELINE.md). |

## Why you can trust it (the Court)

Court is pure code, no model. For the one target file it checks:

1. **P1 ratchet** — stage errors in the file strictly decrease, project stage errors never increase, explicit `any` count never increases.
2. **P2 emit-equivalence** — `ts.transpileModule` the file before/after with the repo's own compiler options; identical JavaScript ⇒ the edit is provably type-only (`ACCEPT_TYPE_ONLY`). Different emit ⇒ `ACCEPT_RUNTIME_FLAGGED` (patch saved to `runs/patches/`, never auto-staged).
3. **P3 tests** — the target test suite passed at baseline and still passes after the edit.
4. **P4 anti-cheat** — added lines are scanned for `as any`, `: any`, `any[]`, `Array<any>`, `Record<..., any>`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `NOSONAR`, `noinspection`, skipped/focused tests; test files may not lose assertions.
5. **P5 complexity + Sonar** — local cyclomatic complexity may not increase; the change is committed on `night-shift/staging`, pushed, a staging→main PR is opened/updated, and Ratchet polls the pull-request quality gate until `OK`, `ERROR/WARN` (issues fed back, staged commit rolled back, retry) or timeout/`UNREACHABLE` (`HELD_SONAR`, rolled back).
6. **P6 scope** — only the one target `.ts/.tsx` file may differ; `tsconfig*`, `package.json`, lockfiles, CI/Sonar/lint configs and `.d.ts` files are off-limits.

Every decision writes a deterministic receipt (`receiptId` = hash of facts, independent of Sonar result and test wall time) to `runs/receipts/`. Full spec: [docs/COURT_SPEC.md](docs/COURT_SPEC.md).

## How it works

```
 target repo (worktree, staging branch only)
   │
   ├─ Mapper (deterministic): tsc --noImplicitAny → import depth via TS compiler API → leaf-first queue
   │
   └─ Omega durable workflow per file, per attempt
        Analyst (agent step; live Omega model or scripted rules)
          → Typist (Tirion headless, one file)            [or scripted fixture stand-in]
            → Court (P1–P6, deterministic)                 → receipt
              → Gate (commit staging → push → PR → poll Sonar PR gate → OK / rollback)
                → final
   │
   ├─ runs/ledger.jsonl  append-only events, idempotency keys sha256(item|stage|attempt|base)
   ├─ runs/heartbeat.log every N seconds (60 s in a real run)
   └─ Reporter: runs/morning-report.md + .html + optional Discord/Slack webhook
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Report: [docs/REPORT_SPEC.md](docs/REPORT_SPEC.md) · Sonar plan: [docs/SONAR_PLAN.md](docs/SONAR_PLAN.md).

## Run it

```bash
npm ci
cp .env.example .env        # optional for demo; needed for a real run
npm run demo:fixture        # keyless judge mode: fixtures/mini-ts, labelled FIXTURE / DEMO
npm run audit -- --run-dir .ratchet-demo/run
npm run verify:fixture      # kills the fixture run mid-Typist, resumes, audits

npm run preflight           # real-mode checks: target, tsc counts, tests, Tirion, Sonar, GitHub
npm run run -- --target /absolute/path/to/swagger
npm run audit               # exits non-zero on any A1–A7 violation
npm run report              # re-render runs/morning-report.md / .html
```

`runs/README.md` explains every artifact. A saved fixture run is kept in `runs/fixture-demo/` as evidence (labelled `FIXTURE / DEMO MODE`, not a real night).

## What is real and what is not

- **Real:** all Court logic, the Omega workflow + checkpoint/resume, the durable on-disk ledger, git staging/commit/PR code, Sonar client and gate polling (tested against mocked HTTP), Tirion headless invocation (`tirion --cd … --prompt @file --mode build --access workspace --prompt-permission-mode allow-and-record --format result-json --ephemeral`; tested with fake binaries), the fixture kill/resume check, CI workflow.
- **Fixture/demo only:** `fixtures/mini-ts` + `fixtures/mini-ts-expected` and the scripted typist/analyst stand-ins. Receipts say `SKIPPED_FIXTURE`; the report says `FIXTURE / DEMO MODE`.
- **Not done:** later ratchet stages (`strictNullChecks`, `strictFunctionTypes`, `useUnknownInCatchVariables`); the live Omega Analyst is tested against a local OpenAI-compatible mock server (`test/live-analyst.test.ts`) but not against a paid provider (no provider auth in this workspace — the scripted analyst is the default and `OMEGA_LIVE_MODEL` selects a live Omega model); the real target run itself.

## Honest limits

- **Erasable syntax:** P2 holds for type erasure. Enums, namespaces, parameter properties, decorator metadata or `verbatimModuleSyntax`-style value imports can change emit; Court treats any emit difference as `RUNTIME_FLAGGED` (the safe direction), so those files never auto-stage.
- **Runtime fixes need a human:** a file whose only clean fix changes runtime behaviour is flagged with a patch, not merged.
- **Analyst context:** the Analyst sees the stage errors, risk signals, test-file flag, previous rejection reasons and an excerpt of the file (first 80 lines, 200 characters per line, read from the item's base commit) — not its call sites; a malformed live reply falls back to the scripted decision, and a live model may never `PROCEED` on a HIGH-risk file.
- **Sonar lag:** the gate is polled with a timeout; no decision within the timeout (or an unreachable API) means `HELD_SONAR` + rollback, never a pass. Rollback re-pushes staging (`--force-with-lease`, `--force` fallback), so the staging branch must be crew-owned: humans only merge the PR, never commit to `night-shift/staging` during a run.
- **Token scopes:** use a fine-grained GitHub token limited to the target fork (contents + pull requests write) and a SonarQube Cloud user token; nothing secret is written to the repo.
- **Target sample size of one:** thresholds were tuned on `nestjs/swagger` (TS 6.0.3, vitest). `noImplicitAny` on test/e2e files often needs runtime changes (mocks typed `any`), so many test files are expected to end as `NEEDS_HUMAN` or `RUNTIME_FLAGGED`; the report states exact numbers.
- **Full suite per attempt:** Court runs the target's test command on every measurable attempt (`npx vitest run`, ~88 s on the target). That is honest but makes a night run slow; tests are not weakened or skipped to speed it up.

## AI tools used, and what I decided myself

- **Tools:** Tirion (the runtime editor of target code), Omega (durable workflow runtime; optional live Analyst model), Claude's idea kit (`ratchet-kit`) for the original concept, and Freebuff (an AI coding agent) to implement the code, tests and docs from that kit in this workspace.
- **Ketan's decisions:** choosing Ratchet from the kit, picking `nestjs/swagger` as the target after measuring candidates, the Court rules and thresholds, the budget caps, and personally verifying the baseline numbers and the real run on his laptop.
