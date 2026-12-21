# Morning Report — mini-ts (fixture)

> FIXTURE / DEMO MODE — a deterministic stand-in edited bundled fixture files; the SonarQube gate was not run.

## Headline

- Shift window: 2026-12-21T09:58:08.734Z → 2026-12-21T09:58:26.948Z (18.2s)
- Files: 2 accepted · 1 runtime-flagged · 2 need you · 0 held by Sonar · 0 not reached (of 5 queued)
- Ratchet (noImplicitAny, stage errors in scope): 10 → 3 (7 closed)
- Stop reason: queue_exhausted

## Gate

- SonarQube PR gate: NOT RUN (fixture/demo mode; labelled SKIPPED_FIXTURE in receipts)
- Staging pull request: not used in fixture mode
- Ratchet's own repo: the CI workflow runs tests with coverage and the SonarQube Cloud scan on main and PRs.

## Proofs

| File | Errors | Emit identical | Receipt | Gate |
| --- | --- | --- | --- | --- |
| `src/format.ts` | 3 → 0 | yes | `58adb0a849ffb909` | SKIPPED_FIXTURE |
| `src/money.ts` | 4 → 0 | yes | `fd8e820dd877749d` | SKIPPED_FIXTURE |

## Cheat Log

- `type any` at `src/cheat.ts:1` (attempt 1) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_
- `type any` at `src/cheat.ts:1` (attempt 2) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_
- `type any` at `src/cheat.ts:1` (attempt 3) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_

## What went wrong

- 2026-12-21T09:58:17.526Z: resumed src/money.ts (attempt 1) from typist (superstep 1; kept input,analyst)
- 2026-12-21T09:58:20.233Z: attempt 1 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- 2026-12-21T09:58:21.593Z: attempt 2 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- 2026-12-21T09:58:22.879Z: attempt 3 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- Stop reason: queue_exhausted

## Needs you

- src/cheat.ts needs a human: cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- src/cheat.ts needs a human: cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- src/cheat.ts needs a human: cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- src/risky.ts needs a human: risk signal: eval()
- Runtime-flagged patch for src/runtime-shift.ts: /workspace/chats/14c1ac44b75b96129ca5c15f/ratchet/.ratchet-demo/run/patches/src-runtime-shift-ts-a1.patch — emitted JavaScript differs, so it was not staged.

## Cost & time

- Wall clock: 18.2s
- Tirion calls: 6 · attempts started: 7
- Analyst model: scripted-analyst (rules-based) · Typist: fixture-scripted-editor (Tirion headless)
- Receipts written: 7 · every number above comes from runs/ledger.jsonl and runs/receipts/

## File board

| File | Status | Errors |
| --- | --- | --- |
| `src/money.ts` | DONE | 4 → 0 |
| `src/cheat.ts` | NEEDS_HUMAN | 1 |
| `src/risky.ts` | NEEDS_HUMAN | 1 |
| `src/runtime-shift.ts` | FLAGGED | 1 |
| `src/format.ts` | DONE | 3 → 0 |

