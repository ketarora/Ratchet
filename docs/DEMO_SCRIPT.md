# DEMO SCRIPT — 3 minutes

Every clip below runs with no cuts that hide status labels. Say "FIXTURE / DEMO" whenever the fixture is on screen, and "real run" only for the target fork footage.

## 0:00–0:25 — The problem, Tirion build & the promise

- "TypeScript repositories turn on `noImplicitAny` one file at a time, by hand. An overnight agent could do it — but who proves the edits are safe?"
- Show `tirion` running inside `Ratchet` (e.g. an edit or review pass via `tirion` + `ketarora_Ratchet` SonarQube quality gate **OK**, 0 issues).
- "Ratchet: built with Tirion, run on Omega (workflow + checkpoints + Omega Memory + SDK tracing), checked by SonarQube. Never touches `main`, and every accepted change carries Court proofs."

## 0:25–1:10 — Fixture demo (keyless)

```bash
npm run demo:fixture
```

Show `night.log`:
- `src/money.ts` → `item_done … errors=4->0 emit=identical gate=SKIPPED_FIXTURE` — "the emitted JavaScript is byte-identical: proof by erasure."
- `src/runtime-shift.ts` → `item_flagged … runtime-affecting` — "Tirion changed runtime behaviour; Ratchet saved the patch and refused to stage it."
- `src/cheat.ts` → `attempt_rejected … cheat: type any at line 1` → `item_needs_human attempts=3` — "three attempts, each rejection reason fed back; it never reached for a human-forced merge."
- `src/risky.ts` → `item_needs_human … risk signal: eval()` — "the Analyst never lets `eval` be auto-edited."

Emphasise the banner: `FIXTURE / DEMO MODE … SonarQube gate SKIPPED_FIXTURE`.

## 1:10–1:50 — Pull the plug (real kill -9, not a simulation)

```bash
npm run verify:fixture
```

- Output: killed during the Typist step → `resumed from typist; Analyst ran once; audit passed (A1-A7)`.
- `npm run audit -- --run-dir .ratchet-demo/run` → `AUDIT PASS`.
- Point at `ledger.jsonl`: `attempt start`, `analyst done`, `attempt resumed`, `typist done`, `court done`, `gate done` — one pass each.

## 1:50–2:35 — The real run

- Footage of the real run in `tmux` on the target fork: `npm run run -- --target ../swagger`, `tail -f runs/night.log` showing `resumed` if the real kill test was recorded, `morning-report.md` open in a browser.
- Read the actual numbers from the report: stage errors X → Y, accepted / flagged / need you, cheat log entries.
- Show the GitHub staging → main PR and the SonarQube Cloud PR gate on the target project. Show the `ketarora/Ratchet` Sonar dashboard and the passing CI check.
- Show `npm run audit` → `AUDIT PASS`.

## 2:35–3:00 — Honest limits and close

- "Erasable syntax only: any edit that changes emitted JavaScript is flagged for review, not merged."
- "Only the `noImplicitAny` stage is built; later stages are documented, not shipped."
- "The fixture is a deterministic stand-in; the real run's log and receipts are in `runs/`."
- "Fork the repo, `npm run demo:fixture` to check it yourself."
