# BASELINE

Measured in this workspace on 21–23 Dec 2026 (Node v24.22.1, npm 11.19.1, TypeScript 6.0.3).

## Target: `ketarora/swagger` @ `03605a1b4ca621696e0705ae4096d28e243c90ac` (fork of `nestjs/swagger`)

Numbers recorded by the Ratchet mapper and baseline at the start of the real run (`runs/baseline.json`, `runs/queue.json`):

| Measurement | Value |
|---|---|
| Files in scope (tsconfig) | **303** |
| Test suite (`npm test --silent`) | 60 files, **929 tests passed**, ~56–80 s |
| `tsc --noEmit` (tsconfig as shipped, `noImplicitAny: false`, `strictNullChecks: false`) | **283 errors**, all in test/e2e files |
| `tsc --noEmit --noImplicitAny` stage | **225 TS7xxx stage errors across 46 queued files** |
| Stage errors split | production (`lib/`): 24 files / 89 errors (10 files carry a runtime-risk signal) · tests + e2e: 22 files / 136 errors |
| In scope | 725 explicit `any`, 7 suppression comments (both tracked by the Court so they can never rise) |
| `tsconfig.json` includes | `lib/**`, `test/**`, `e2e/**` |

An earlier measurement on the upstream clone (before the fork was cut) showed 223 stage errors; the fork at `03605a1b` measures 225, and that is the number the real run used. Re-verify on the fork with `npm run preflight` (it re-runs `tsc` twice and the full test suite). The real run's record lives in `runs/README.md` and `runs/morning-report.md`.

## Ratchet's own repo

| Measurement | Value |
|---|---|
| `npm run typecheck` | clean (TypeScript 6.0.3, strict, noUnusedLocals) |
| `npm test` | 49 tests in 3 files; v8 coverage thresholds enforced (lines ≥ 80%, functions ≥ 80%, branches ≥ 70%, statements ≥ 80%); CI uploads `lcov.info` to SonarQube Cloud |
| `npm run demo:fixture` | 5 queued files: 2 accepted (`ACCEPT_TYPE_ONLY`), 1 runtime-flagged, 2 `NEEDS_HUMAN` (cheat ×3 attempts, `eval()` risk); stage errors 10 → 3; audit passes |
| `npm run verify:fixture` | kill -9 during Typist → resume `from=typist`, Analyst ran once, audit passes |

## Fixture repo (`fixtures/mini-ts`)

| File | Stage errors | Expected scripted edit | Outcome |
|---|---|---|---|
| `src/money.ts` | 4 | parameter/return types | `ACCEPT_TYPE_ONLY`, emit identical |
| `src/format.ts` | 3 | interface + parameter types | `ACCEPT_TYPE_ONLY`, emit identical |
| `src/runtime-shift.ts` | 1 | `const n = Number(value)` | `ACCEPT_RUNTIME_FLAGGED` (emit differs) |
| `src/cheat.ts` | 1 | `value: any` | `REJECT` ×3 → `NEEDS_HUMAN` (cheat: type any + explicit any count rose) |
| `src/risky.ts` | 1 | `eval(code)` untouched | `NEEDS_HUMAN` (risk signal `eval()`) |
| `test/run.ts` | 0 | — | passes at baseline and after accepted edits |
