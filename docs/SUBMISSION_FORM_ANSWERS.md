# SUBMISSION FORM — ready-to-paste answers

Every number here comes from the real run in `runs/` (ledger, receipts, morning report), from SonarQube Cloud, or from GitHub. Do not paste a link before the video is live.

## Part 1 — Project Details

**Project title**

> Ratchet — an overnight strictness ratchet for TypeScript

**Demo video** (paste your YouTube Unlisted/Public link)

> `https://youtu.be/<your-video-id>`

The 3:03 film shows: (1) Tirion editing one target file per call inside the crew, with the real `runs/tirion/` logs; (2) the agents at work — Analyst → Typist → Court → Gate on the real `nestjs/swagger` fork (8 accepted, 225 → 194 `noImplicitAny` errors); (3) the pull-the-plug test — `npm run verify:fixture` kills the process mid-Typist, restarts the same command, Omega resumes from the checkpoint, the Analyst does not run twice, the ledger stays idempotent (labelled FIXTURE / DEMO on screen), plus the real run's own resume from the Gate checkpoint on item 2.

**GitHub repository**

> https://github.com/ketarora/Ratchet

**SonarQube Cloud project**

> https://sonarqube.us/dashboard?id=ketarora_Ratchet

Main branch: quality gate **OK**, 0 open issues (0 bugs, 0 vulnerabilities, 0 code smells), 85.6% coverage, 0.8% duplication, CI run `51391772720` on `58d53c8` green with lcov uploaded. Target project for the pull request: `https://sonarqube.us/dashboard?id=ketarora_swagger`.

**Run log**

> https://github.com/ketarora/Ratchet/blob/main/runs/night.log
> https://github.com/ketarora/Ratchet/blob/main/runs/morning-report.md
> https://github.com/ketarora/Ratchet/tree/main/runs (ledger.jsonl, heartbeat.log, receipts/, items/, tirion/ logs, patches/, run-meta.json)

**Read this before pasting (honesty):** the real run in `runs/` started 23 Dec 14:06:56 UTC (19:36 IST) and ended 15:36:44 UTC (21:06 IST) — **1h 30m of wall clock**, with a budget cap of 89 minutes, not 6 hours. It was resumed three times (gate pause after a real bug fix, two process deaths between items, one budget extension); every stop and resume is in `runs/night.log` and `runs/ledger.jsonl`. The form asks for a run log of at least 6 hours; this log does not meet that. Submit it honestly as a 1h 30m budget-capped run and state that in the answer text. Do not change the timestamps.

**What chore do your agents take care of, and how do they work?**

> Ratchet takes one boring, risky chore: turning on a TypeScript strictness stage (`noImplicitAny`) on a legacy codebase, file by file, overnight, without breaking runtime behaviour. On the `ketarora/swagger` fork it mapped 303 files, queued 46 files with 225 `noImplicitAny` stage errors, and worked them leaves-first in dependency order.
>
> Four steps per file, each one a node in a durable Omega workflow:
> 1. **Analyst** — reads the file's errors and risk signals and says PROCEED or NEEDS_HUMAN. Files that touch `eval`, `new Function`, `Proxy`, `Reflect`, `Object.defineProperty` or `__proto__` go to a human (6 in this run).
> 2. **Typist (Tirion)** — Sonar's coding agent, called headless in `--mode build`, edits exactly one file. 10 Tirion calls in the real run.
> 3. **Court** — deterministic, zero LLM calls, six proofs (P1–P6): errors go down; the diff is type-only (no `any`, casts, `@ts-ignore`, `NOSONAR`, `@ts-expect-error`); the emitted JavaScript before and after is byte-identical (proof by erasure — a runtime-affecting edit, e.g. an `enum`, is flagged and its patch quarantined in `runs/patches/`, never staged); the full test suite (929 tests) stays green; complexity does not rise; the diff touches only that one file. A rejection's reasons are fed to the next attempt.
> 4. **Gate (SonarQube Cloud + GitHub)** — commits to `night-shift/staging` with `Ratchet-Item` / `Ratchet-Receipt` trailers, pushes, and passes only when SonarQube Cloud's pull-request analysis for the commit it just pushed reports gate OK. It reads the PR's analyzed commit from `/api/project_pull_requests/list` and requires it to equal the local HEAD (`expectedRevision`); a red gate feeds failed conditions back to Tirion, a timeout rolls staging back. The crew never touches `master`; a human merges PR #6.
>
> **State and resume:** each node's checkpoint is saved through Omega (`workflow.checkpointed`), Omega Memory carries accepted type signatures and rejection lessons from child files to parent files (semantic + episodic; 16 records) and Omega SDK records the spans (64). Pulling the plug is tested by `npm run verify:fixture`: the process is killed mid-Typist, the same command restarts, Omega resumes from the checkpoint, the Analyst does not run again, the ledger stays idempotent, and the audit passes A1–A7. In the real run, the process was also really stopped while item 2 was waiting at the gate (after fixing the gate's PR-analysis check) and resumed **from the gate checkpoint** in 6 seconds; later process deaths between items resumed from the ledger.
>
> **Audit:** `npm run audit` re-checks seven invariants from raw files: idempotent events (A1), receipt-backed staging and untouched base branch (A2/A4), monotonic ratchet (A3), heartbeat continuity (A5), named resume points (A6), budget caps and no events after `endedAt` (A7). Current result: **AUDIT PASS A1–A7**.

**How far did you take Tirion, Omega and SonarQube?**

> **Tirion** is the only editor of target code: headless build mode, one file per call, 10 calls in the real run (35 s to 5 m 48 s per file, $0.03–$0.16 per file in its own logs). It closed 8 files with byte-identical JS emit (including a 17-error visitor and a 3-error helper), and its edits were rejected or re-routed when they changed runtime emit or touched a risk signal. Limits we hit: one high-demand retry, and complex files can take ~6 minutes.
>
> **Omega** runs the whole crew as one durable workflow per file: every step is a node with a checkpoint, so a kill at any step resumes from the last completed node. We exercised it for real (resume `from=gate` in the real run, `from=typist` in the kill test) and used Memory + tracing (16 records, 64 spans). Gaps we found: a resume kept the stored time budget and ignored an explicit `--max-minutes` (fixed in `src/runner.ts`: the flag now updates the cap in `run-meta.json` on resume); the audit's gap rule only counted attempt-level resumes, so a death between items had no record (fixed: a run-level resume now counts, as RUNBOOK A5 says).
>
> **SonarQube Cloud** gates every accepted commit of the real run: `ketarora/swagger` uses automatic analysis, and PR #6 (`night-shift/staging → master`) reports "Quality Gate passed" with the gate bound to the exact pushed commit. This repository is scanned by SonarQube Cloud too: gate OK on `main`, 0 open issues, 85.6% coverage, 0.8% duplication, CI green. Gap we hit: `/api/project_analyses/search?pullRequest=N` ignores the PR filter and returns the main-branch analysis on SonarQube Cloud, so the gate could not tell a fresh PR analysis from a stale one. Fix: read `/api/project_pull_requests/list`, find the PR by key, and require its analyzed revision to equal the pushed HEAD. We also had to install the SonarQube Cloud US GitHub App on the fork before any PR analysis ran (probe PR #5, then closed).
>
> **Honest limits:** only the `noImplicitAny` stage is built; test/e2e mocks stay for a human; runtime-affecting edits are flagged, not merged; the real run worked 8 of 46 queued files in 1h 30m (2 flagged, 6 needs human, 30 still queued at the budget stop), so the morning review is small but not finished.

## Part 2 — Best Morning Report (optional)

**Morning report** (paste as text or link)

> https://github.com/ketarora/Ratchet/blob/main/runs/morning-report.md — single-file dashboard: `runs/morning-report.html` (also `docs/assets/morning-report-real.png`).
>
> Text: "Morning, Ketan. Ratchet worked `ketarora/swagger` for 1h 30m with 10 Tirion calls. 8 files accepted (225 → 194 `noImplicitAny` stage errors, 14% closed; every commit on `night-shift/staging` has a receipt, byte-identical JS emit and a green SonarQube Cloud PR gate for that exact commit). What did not go through: 2 files flagged because their emitted JavaScript changed (`lib/utils/enum.utils.ts`, `lib/document-builder.ts` — patches saved in `runs/patches/`, not merged), 6 files sent to you because of runtime risk signals (Reflect/Object.defineProperty), 0 held by Sonar, and 30 files still queued when the budget stopped the shift. The run was really stopped and resumed three times (a gate bug fix, two process deaths, a budget extension) — `runs/night.log` has every event, and `npm run audit` passes A1–A7. PR #6 is open for your review; merge or close, the crew never touches master. Stuck/odd things: `document-builder.ts` was flagged for emit drift; the first resume ignored `--max-minutes`; the gate needed the PR's analyzed commit, not the main-branch analysis. Start with `runs/morning-report.md` § 'What needs a human'."

## Part 3 — Feedback

**What did you like about Tirion, and what would you improve?**

> **Liked:** headless `--mode build` is genuinely usable in automation. It edits one file per call with clean, minimal diffs: 10 calls on a real `nestjs/swagger` fork produced 8 type-only changes that kept emitted JavaScript byte-identical, including a 17-error visitor file in 35 s. Tool calls are logged clearly (`apply_patch`, `read_slice`), costs and tokens are in the session summary ($0.03–$0.16 per file), and it retried cleanly on a temporary high-demand error. It is a good fit inside a deterministic court that checks its output.
>
> **Broke / improve:** one call hit "model is currently experiencing high demand" and needed a retry; complex files are slow (one enum file took 5 m 48 s for 2 errors), and it sometimes reads more files than the one it should edit (we had to check one-file diffs in the Court). Wishes: a structured JSON result (files changed, unified diff, token/cost totals) so CI does not parse text; a hard per-file timeout flag; a `--dry-run` or explain mode; and a mode that refuses to touch files outside a given allow-list. Docs for the build-mode tool list and exit codes could be shorter and clearer.

**What did you like about Omega, and what would you improve?**

> **Liked:** the durable workflow model paid off for real. Every node (`workflow.checkpointed`) is resumable, and after we killed the process mid-Typist the same command came back from the checkpoint, the Analyst did not re-run, and the ledger stayed idempotent. In the real run a stop at the Gate checkpoint resumed in 6 seconds and kept input/analyst/typist/court. Omega Memory (semantic + episodic, 16 records) gave child-file lessons back to parent files, and the SDK spans (64) plus trace file made the run easy to inspect. Errors (e.g. a bad structured output) surfaced clearly as typed events.
>
> **Broke / improve:** resuming a run kept the stored time budget and silently ignored an explicit `--max-minutes` on the restart, so we had to fix our runner to persist a raised cap (and an audit gap appeared when the process died between nodes, with no in-flight node to resume). A resume of a run that stopped on its budget could not be extended at all without a code change. Wishes: document how resume interacts with limits and allow explicit limit overrides with an event in the trace; export a typed event schema (zod/JSON Schema) for `workflow.checkpointed`; a `resume --dry-run` that prints the next nodes; and a small local mock for tests (we wrapped the API, but an official mock would help offline development).

## Part 4 — Keychron giveaway (optional)

Post on X and LinkedIn (drafts in `docs/SUBMISSION_PACK.md` §4–5), tag @SonarSource, @FutureAGI_, @WeMakeDevs, say it is for the Night Shift hackathon, and paste both live links here. The posts must be live before the deadline.

## Final checklist before you hit Submit

- [ ] Video is live (YouTube Unlisted/Public) and the link opens and plays with sound.
- [ ] Repo link opens in a logged-out window: https://github.com/ketarora/Ratchet (public).
- [ ] Sonar link opens: https://sonarqube.us/dashboard?id=ketarora_Ratchet (gate OK on main).
- [ ] Run log link opens and you have stated its real length (1h 30m) in the answers.
- [ ] X and LinkedIn posts are live and tagged.
- [ ] Omega repo starred; feedback form filled (the answers above cover the same text).
- [ ] **Submit before 23:45 IST** to leave a buffer.
