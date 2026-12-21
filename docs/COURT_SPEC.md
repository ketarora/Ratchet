# COURT SPEC — proofs a change must carry

Court (`src/court.ts`) is pure code. It never calls a model. Every verdict is reproducible from the receipt.

## Inputs

`before` (file at the item's base commit), `after` (file in the worktree), changed files vs base (`git diff --name-only` + untracked), target `tsconfig` compiler options, stage `tsc --noImplicitAny` summaries before/after, baseline test status, test run result, previous metrics (`state.json` + explicit-`any` count at base).

## Proofs

**P1 Ratchet monotonic.** With `--noImplicitAny`:
- (a) stage errors (TS7xxx) in the target file strictly decrease;
- (b) project-wide stage errors never increase;
- (c) explicit `any` token count in the file never increases (`\bany\b`).

**P2 Emit-equivalence ("proof by erasure").** The target's tsconfig options are loaded with the TypeScript API, then `before` and `after` are transpiled with `ts.transpileModule` (single-file, types stripped, comments kept) and normalised (CRLF → LF, trailing whitespace trimmed, blank lines collapsed). Byte-identical output ⇒ `ACCEPT_TYPE_ONLY`: for erasable TypeScript syntax the emitted JavaScript is unchanged, so runtime behaviour is provably unchanged. Different output ⇒ `ACCEPT_RUNTIME_FLAGGED` (still needs P1, P3, P4, P5, P6): a patch of the diff is saved under `runs/patches/`, the emitted hashes are recorded in the receipt, and the change is **not** auto-staged.
Caveat: enums, namespaces, parameter properties, decorator metadata and value-carrying imports can change emit; Court treats any difference as runtime-affecting (safe direction).

**P3 Tests.** The target test command (`RATCHET_TEST_CMD`, default `npm test --silent`) must have passed at baseline (otherwise the run refuses to start) and must pass after the change. Test output total is parsed (`Tests N passed` for vitest, `# pass N` for node:test) when present.

**P4 Anti-suppression / anti-cheat.** Added lines only (LCS diff, no external dependency) are scanned for: `as any`, `: any` (also `type any`), `any[]`, `Array<any>`, `Record<..., any>`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `NOSONAR`, `noinspection`, `it/test/describe.skip|only`, `xit/xdescribe/fit/fdescribe`. Test files may not lose assertions (`expect(`, `assert(…)`, `assertThat(`). Each finding records pattern, line and trimmed text; the report's Cheat Log quotes the pattern, file:line, attempt and the retry reasons handed back to the Typist.

**P5 Complexity + Sonar gate.** Local deterministic cyclomatic complexity (if/else, `?:`, loops, `case`, `catch`, `&&`, `||`, `??`) must not increase — type annotations never need a new branch. The SonarQube gate is enforced by the Gate step after Court accepts: PR analysis of the staging→main pull request must be `OK`; `ERROR`/`WARN` conditions and up to 8 PR issues are fed back as rejection reasons and the staged commit is rolled back; no decision within the timeout or an unreachable API is `HELD_SONAR` (never a pass).

**P6 Scope.** Only the one target file may differ from the base commit, and it must be an allowed `.ts/.tsx` source (not `.d.ts`, not a path traversal, not `tsconfig*.json`, `package.json`, lockfiles, CI config, `sonar-project.properties`, lint or test-runner configs). Any `git HEAD` move during the Typist step is a reject.

## Verdicts

- `ACCEPT_TYPE_ONLY` — P1, P3, P4, P5(local), P6 pass and emit is identical → committed to `night-shift/staging`; the Gate still requires Sonar `OK` (or `SKIPPED_FIXTURE` in fixture mode) before the item is `DONE`.
- `ACCEPT_RUNTIME_FLAGGED` — P1, P3, P4, P5(local), P6 pass but emit differs → patch saved to `runs/patches/`, item `FLAGGED`, nothing committed.
- `REJECT(reasons[])` — retry with the reasons fed back (up to `RATCHET_MAX_ATTEMPTS`, default 3 total attempts: 1 + 2 retries); after the last attempt the item is `NEEDS_HUMAN`.
- `NEEDS_HUMAN` — Analyst (or live model / risk rule) asked for a human; Typist is skipped.
- `HELD_SONAR` — gate timed out/unreachable, or push/PR failed; staging rolled back.

## Receipt (`runs/receipts/<slug>-a<n>.json`)

```
{receiptId, ts, runId, itemId, file, attempt, baseSha, verdict, reasons,
 beforeHash, afterHash, emitHashBefore, emitHashAfter, emitIdentical,
 tsc:{fileBefore,fileAfter,projectBefore,projectAfter},
 anyCount:{before,after}, complexity:{before,after}, cheat:[{pattern,line,text}],
 tests:{baselinePassed,ran,passed,total,durationMs},
 sonar:{gate,newIssues,pr?,url?,note?},
 typist:{provider,exitCode,durationMs,changed,note?},
 analyst:{source,verdict,risk}, model, patch?}
```

`receiptId` is a 16-hex hash of the canonical facts (hashes, metrics, verdict, cheat, tests without wall time). Sonar fields and test duration are excluded so retries of the gate or slower nights do not change the id.

## Court tests shipped (`test/units.test.ts`, `test/flow.test.ts`)

1. Annotations only → emit identical → `ACCEPT_TYPE_ONLY` (fixture `money.ts`, `format.ts`; unit test).
2. Runtime change → emit differs → `ACCEPT_RUNTIME_FLAGGED` (fixture `runtime-shift.ts` adds `Number(value)`).
3. `as any` / `: any` introduced → REJECT with pattern+line (unit + fixture `cheat.ts` ×3 → `NEEDS_HUMAN`).
4. `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `NOSONAR`, `noinspection`, skipped tests → REJECT (unit).
5. Project errors rise while file's fall → REJECT (unit; audit A3 also checks receipts).
6. Removed assertions in a test file → REJECT (unit).
7. Unrelated file changed / forbidden config file as target → REJECT (unit).
8. Comment-only and whitespace-only changes keep emit equality (unit).
9. Enum / namespace / parameter-property edits change emit → runtime-flagged (unit `ACCEPT_RUNTIME_FLAGGED`; logic identical for any emit diff).
10. Complexity increase → REJECT (unit + fixture `runtime-shift` attempt variant).
11. Receipt deterministic: same inputs → same id; changing only Sonar or test duration keeps the id (unit).
12. Real-mode Sonar gate: red gate → reject with condition + issue feedback → retry → green gate → only the green commit stays on staging (`test/flow.test.ts`, mocked HTTP + local bare remote).
13. Real-mode gate timeout (`NONE` forever) → `HELD_SONAR`, commit rolled back locally and on the remote, audit still passes (`test/flow.test.ts`).
14. Live Omega Analyst path: with `OMEGA_LIVE_MODEL=openai-compatible:mock-model` and a local mock server, the prompt carries the file excerpt, the reply is recorded with `source: "live"` and the receipt names the model (`test/live-analyst.test.ts`).
