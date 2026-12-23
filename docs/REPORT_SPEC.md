# MORNING REPORT SPEC

Facts are computed from `ledger.jsonl`, `receipts/`, `baseline.json`, `state.json`, `heartbeat.log`, `queue.json`, `run-meta.json` and the target git log (`src/reporter.ts`). Nothing in the report is model-generated.

## Sections

1. **Headline** — shift window, files accepted / runtime-flagged / need a human / held by Sonar / not reached, ratchet click `X → Y` stage errors (from baseline tsc and the final tsc run), stop reason. Explicit `FIXTURE / DEMO MODE` banner when `meta.mode === "fixture"`.
2. **Gate** — SonarQube PR gate status (`OK` / `DISABLED` / `SKIPPED_FIXTURE` / not run), staging PR link when one exists, and the crew's own project gate link if configured. Never claims a gate that did not run.
3. **Proofs** — per-file table: status, stage errors before → after, explicit-any before → after, emitted JavaScript identical or not, gate. Accepted receipts listed with receipt ids.
4. **Cheat Log** — every blocked shortcut: pattern, file:line, attempt, deadpan one-liner (`CHEAT_COMMENTS`), and the retry reasons sent to the Typist.
5. **What went wrong** — rejected attempts with reasons, workflow errors, budget stops, and heartbeat gaps with whether a recorded resume covered them.
6. **Needs you** — runtime-flagged patches with paths, `NEEDS_HUMAN` items with reasons, `HELD_SONAR` items, and the staging pull request to review/merge.
7. **Cost & time** — wall clock, Tirion calls used vs cap, heartbeats, attempts, target test runs, analyst model label (`scripted-analyst (rules-based)` or the live model id), Omega Memory record count (`semantic` + `episodic`), and Omega SDK trace span count. No USD figure is invented; Tirion usage is not reported per call.
8. **Night Court Dossier (Interactive HTML)** — dependency-depth DAG heat map built from `queue.json` (`Depth 0` leaves → parent depths) with click-to-inspect proof receipts (`receiptId`, `emitHashBefore`/`emitHashAfter`, complexity, explicit `any`, Sonar gate, saved patch), a 4-panel deterministic Night Shift comic recap, and a one-click browser Web Speech API Morning Voice Briefing generated strictly from computed facts; inline CSS/JS, light and dark, zero external requests.

## Delivery

- `runs/morning-report.md` and `runs/morning-report.html` (single file, no external requests).
- Optional `DISCORD_WEBHOOK_URL`: POST `{content, text}` with the headline; failures are reported as `webhook=false`, never silently hidden.
- `npm run report` re-renders from the artifacts on disk. `npm run audit` checks the invariants separately.
- No secrets are written into reports; staged paths are used.
