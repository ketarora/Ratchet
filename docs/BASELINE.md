# BASELINE

Measured in this workspace on 21 Dec 2026 (Node v24.22.1, npm 11.19.1, TypeScript 6.0.3).

## Target: `nestjs/swagger` (to be forked as `ketarora/swagger`)

Upstream clone at `/tmp/nestcands/swagger` with `node_modules` installed (`npm ci`):

| Measurement | Value |
|---|---|
| Test suite (`npx vitest run`) | 60 files, **927 tests passed**, ~88 s |
| `tsc --noEmit` (tsconfig as shipped, `noImplicitAny: false`, `strictNullChecks: false`) | **283 errors**, all in test/e2e files |
| `tsc --noEmit --noImplicitAny` | **508 errors total**, of which **223 are TS7xxx stage errors across 46 files** |
| Stage errors split | lib: 91 errors (~21 files; top: `lib/services/schema-object-factory.ts` 22, `lib/plugin/visitors/model-class.visitor.ts` 17) · test+e2e: 132 errors |
| `tsconfig.json` includes | `lib/**`, `test/**`, `e2e/**` |

Re-verify on the fork with `npm run preflight` (it re-runs `tsc` twice and the full test suite). Re-check these numbers on the exact fork commit and put the commit SHA in `runs/README.md` after the real run.

## Ratchet's own repo

| Measurement | Value |
|---|---|
| `npm run typecheck` | clean (TypeScript 6.0.3, strict, noUnusedLocals) |
| `npm test` | 45 tests in 2 files, coverage thresholds pass (94.7% lines, 80.3% branches, 95.0% functions, 92.9% statements) |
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
