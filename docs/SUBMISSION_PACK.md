# SUBMISSION PACK — copy, record, submit

Deadline: **Wed 23 Dec 2026, 23:59 IST**. Fill every `{{...}}` from `runs/morning-report.md` AFTER the real run. Never post a number that the report or SonarQube Cloud does not show.

## 1. Before posting (must be true)

- [ ] `npm run audit` printed `AUDIT PASS (A1-A7)` on the real `runs/` folder.
- [ ] `ketarora/Ratchet` CI is green, including the SonarQube Cloud scan of `ketarora_Ratchet`.
- [ ] The staging PR on `ketarora/swagger` shows the SonarQube Cloud PR gate result.
- [ ] `README.md` and `runs/README.md` have the real run numbers and the `runs/` commit is pushed.
- [ ] `docs/SONAR_LOG.md` lists only findings that really appeared.

## 2. 3-minute video (screen recording, one take is fine)

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:25 | `tirion` session in `Ratchet` + `README.md` status table | "Ratchet is an overnight strictness ratchet for TypeScript, built and verified with Tirion + SonarQube." |
| 0:25–0:50 | `npm run demo:fixture` summary + `runs/fixture-demo/` tree | "Labelled FIXTURE/DEMO: 10 stage errors down to 3, 2 accepted, 1 flagged, 2 need a human." |
| 0:50–1:15 | `npm run verify:fixture` output | "I kill the process mid-Typist, resume from the Omega checkpoint, and the Analyst does not run twice. Audit passes." |
| 1:15–1:55 | Real `runs/morning-report.html` (DAG inspector + 4-panel comic + Voice Briefing) + `ledger.jsonl` | "This is the real overnight run on nestjs/swagger: {{accepted}} accepted, {{needsHuman}} need a human, {{tirionCalls}} Tirion calls, {{wallClock}} wall clock, plus Omega Memory carrying learned signatures across the DAG." |
| 1:55–2:20 | Staging PR on `ketarora/swagger` + Sonar PR gate | "The crew never touches master. Staging PR only, and SonarQube Cloud's analysis-synced gate decides what stays." |
| 2:20–2:45 | SonarQube Cloud `ketarora_Ratchet` dashboard + GitHub Actions run | "Ratchet is checked by SonarQube Cloud too; CI uploads tests, coverage and the scan." |
| 2:45–3:00 | `docs/ARCHITECTURE.md` or Court spec | "Court proofs: type-only diff, ratchet never goes down, anti-cheat, audit invariants A1–A7." |

## 3. X post draft

> I built Ratchet for the @WeMakeDevs Night Shift hackathon: an overnight strictness ratchet for TypeScript.
>
> On a fork of nestjs/swagger, an @FutureAGI_ Omega crew + @SonarSource Tirion proposes type-only fixes, a deterministic Court + SonarQube Cloud gate accepts only provably safe diffs, and every commit carries a receipt. Kill mid-run and it resumes from checkpoint.
>
> Real overnight run: {{accepted}} accepted, {{needsHuman}} need a human, stage errors {{startErrors}} -> {{endErrors}}. Repo: https://github.com/ketarora/Ratchet
>
> @SonarSource @FutureAGI_ @WeMakeDevs #NightShift #TypeScript #SonarQube #FutureAGI

## 4. LinkedIn post draft

> **Ratchet — an overnight strictness ratchet for TypeScript**
>
> Hackathons reward demos. Overnight code changes need proof. That is the gap Ratchet fills.
>
> What it does:
> - Turns on `noImplicitAny` on a fork of `nestjs/swagger` ({{queuedFiles}} files in scope) and works the queue overnight.
> - An Analyst decides PROCEED or NEEDS_HUMAN. Tirion makes the edit. The Court checks it: type-only diff, no explicit `any`, no NOSONAR, tests still pass, ratchet never goes down.
> - A commit stays on `night-shift/staging` only if SonarQube Cloud's pull-request gate is green. The crew never touches `master`; a human merges the staging PR.
> - Omega supplies the workflow, checkpoints and the live/scripted Analyst. `kill -9` mid-run resumes from the last checkpoint without repeating finished steps.
> - An audit script re-checks seven invariants (A1–A7) from the ledger, receipts and heartbeat log.
>
> Result from the real overnight run ({{date}}): {{accepted}} changes accepted, {{needsHuman}} sent to a human, stage errors {{startErrors}} → {{endErrors}}, {{tirionCalls}} Tirion calls, {{wallClock}} wall clock. Fixture demo and all proofs: https://github.com/ketarora/Ratchet
>
> Thanks to WeMakeDevs, Sonar and Future AGI for the Night Shift hackathon. Feedback on Omega: {{feedbackLine}}
>
> #TypeScript #SonarQube #FutureAGI #WeMakeDevs #AIagents

## 5. Final submission checklist

- [ ] X post published (links to repo and video).
- [ ] LinkedIn post published.
- [ ] Omega repo starred.
- [ ] Feedback form filled with honest notes (what worked, what was hard, what you want next).
- [ ] Submission form has the repo link, video link and both post links before **Wed 23 Dec 23:59 IST**.
