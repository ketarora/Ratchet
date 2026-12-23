# Morning Report — mini-ts (fixture)

> FIXTURE / DEMO MODE — a deterministic stand-in edited bundled fixture files; the SonarQube gate was not run.

## Morning Briefing

Fixture demo complete on mini-ts (fixture). In 26.6s, Ratchet processed 5 queued files: 2 accepted with proof by erasure, 1 runtime-flagged with patches saved, 2 routed to human review, and 0 held by Sonar. Stage noImplicitAny errors moved from 10 to 3. The crew survived 1 crash resume without repeating finished steps. Court blocked 3 shortcut attempts. Omega Memory recorded 2 type signatures and 3 lessons. No staging pull request was opened.

## Headline

- Shift window: 2026-12-23T11:13:45.092Z → 2026-12-23T11:14:11.731Z (26.6s)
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
| `src/format.ts` | 3 → 0 | yes | `66ac8c8859d4b832` | SKIPPED_FIXTURE |
| `src/money.ts` | 4 → 0 | yes | `5b4d060fa08af87c` | SKIPPED_FIXTURE |

## Cheat Log

- `type any` at `src/cheat.ts:1` (attempt 1) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_
- `type any` at `src/cheat.ts:1` (attempt 2) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_
- `type any` at `src/cheat.ts:1` (attempt 3) — Reached for `any`. The Court reached for the red card. _export function lengthOf(value: any): number {_

## What went wrong

- 2026-12-23T11:13:59.147Z: resumed src/money.ts (attempt 1) from typist (superstep 1; kept input,analyst)
- 2026-12-23T11:14:02.880Z: attempt 1 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- 2026-12-23T11:14:04.295Z: attempt 2 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- 2026-12-23T11:14:05.799Z: attempt 3 on src/cheat.ts rejected — cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- Stop reason: queue_exhausted

## Needs you

- src/cheat.ts needs a human: cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- src/risky.ts needs a human: risk signal: eval()
- Runtime-flagged patch for src/runtime-shift.ts: D:\Download\HACK NIGHTS\HACK NIGHTS\Ratchet\.ratchet-demo\run\patches\src-runtime-shift-ts-a1.patch — emitted JavaScript differs, so it was not staged.

## Omega Memory & Traces

- Omega Memory records: 5 (2 semantic signatures, 3 episodic lessons)
- Omega SDK trace spans: 28 (0 error spans)
- `semantic`: src/money.ts (4->0 errors): export function addMoney(a: number, b: number): number | export function formatPaise(paise: number, symbol: string): string
- `semantic`: src/format.ts (3->0 errors): export function totalOf(items: PricedItem[]): number | export function receiptLine(items: PricedItem[], name: string): string
- `episodic`: src/cheat.ts [REJECT]: cheat: type any at line 1; ratchet: explicit any count in the file increased (0 -> 1)
- `episodic`: src/risky.ts [NEEDS_HUMAN]: risk signal: eval()
- `episodic`: src/runtime-shift.ts [FLAGGED]: runtime-affecting: emitted JavaScript differs from the original

## Cost & time

- Wall clock: 26.6s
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

