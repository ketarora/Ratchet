# SUBMISSION PACK — copy, record, submit

Deadline: **Wed 23 Dec 2026, 23:59 IST**. Every number below comes from the real run (`runs/morning-report.md`) or from SonarQube Cloud / GitHub. Do not post a number that the report or the dashboard does not show.

## 1. What is in the box

| Item | Where |
|---|---|
| Repository (public) | https://github.com/ketarora/Ratchet |
| Real run dossier | `runs/morning-report.md` · `runs/morning-report.html` |
| Target pull request (human merges; bot never merges) | https://github.com/ketarora/swagger/pull/6 (#6, `night-shift/staging → master`, SonarQube Cloud PR gate: PASSED) |
| Video — draft with AI voice | `ratchet-demo-track.mp4` (1080p, 3:02, captions burned in) |
| Video — Ketan's voice | record from `CAMERA_SCRIPT.md`, merge with `merge-voice.ps1` → `ratchet-final-submission.mp4` |
| Captions file | `ratchet-demo.srt` |
| Camera script / teleprompter | [`CAMERA_SCRIPT.md`](CAMERA_SCRIPT.md) · also `docs/DEMO_SCRIPT.md` in the repo |
| SonarQube Cloud (own repo) | https://sonarqube.us/dashboard?id=ketarora_Ratchet — gate OK, 0 open issues, 85.6% coverage |
| SonarQube Cloud (target PR) | https://github.com/ketarora/swagger/pull/6 — "Quality Gate passed" from `sonarqube-cloud-us` |

## 2. Before posting (must be true)

- [ ] `npm run audit` printed `AUDIT PASS (A1-A7)` on the real `runs/` folder.
- [ ] `ketarora/Ratchet` CI is green, including the SonarQube Cloud scan of `ketarora_Ratchet`.
- [ ] PR #6 on `ketarora/swagger` is open with **8 accepted** commits and shows the SonarQube Cloud quality gate: **PASSED**.
- [ ] `README.md` and `runs/README.md` show the real run numbers; the `runs/` commit is pushed.
- [ ] Your video is uploaded and plays with sound (check the first 10 seconds).

## 3. The 3-minute video

1. Open `ratchet-demo-track.mp4` once to see the flow (it has a draft AI voice).
2. Record your voice reading `CAMERA_SCRIPT.md` (bold lines, time windows). Quiet room, phone/earphone mic 15–20 cm from your mouth. Target length 3:02.
3. From `D:\Download\HACK NIGHTS\HACK NIGHTS\` merge your audio over the video:

   ```powershell
   .\merge-voice.ps1 -AudioPath .\your-voice.m4a
   ```

   → writes `ratchet-final-submission.mp4` (1080p video + your voice, loudness-normalised).
4. Upload `ratchet-final-submission.mp4` to YouTube (Unlisted or Public). Copy the link.
5. If you run out of time, upload `ratchet-demo-track.mp4` as the backup and say in the post that the narration is a draft AI voiceover.

Video story in one line: **Ratchet turns on `noImplicitAny` overnight, and every accepted edit is proven safe by deterministic Court proofs + byte-identical JS emit + a SonarQube Cloud PR gate bound to the exact commit.**

## 4. X post draft

> I built Ratchet for the @WeMakeDevs Night Shift hackathon: an overnight strictness ratchet for TypeScript.
>
> On a fork of nestjs/swagger, an @FutureAGI_ Omega crew + @SonarSource Tirion edits one file at a time. A deterministic Court checks 6 proofs (type-only diff, byte-identical JS emit, full tests, no cheats, complexity, one file). A commit stays on staging only if the @SonarSource SonarQube Cloud PR gate is green for that exact commit.
>
> Real run: 10 Tirion calls, 8 files accepted, 6 sent to a human, noImplicitAny errors 225 → 194, 1h 30m wall clock, audit A1–A7 PASS. The crew never touches master.
>
> PR: https://github.com/ketarora/swagger/pull/6
> Code + receipts: https://github.com/ketarora/Ratchet
>
> @WeMakeDevs @SonarSource @FutureAGI_ #NightShift #TypeScript #SonarQube #FutureAGI

## 5. LinkedIn post draft

> **Ratchet — an overnight strictness ratchet for TypeScript**
>
> Hackathons reward demos. Overnight code changes need proof. That is the gap Ratchet fills.
>
> What it does:
> - Turns on `noImplicitAny` on a fork of `nestjs/swagger` (303 files in scope, 46 queued, 225 stage errors) and works the queue overnight.
> - An Analyst decides PROCEED or NEEDS_HUMAN. Tirion (Sonar's coding agent) makes the edit. The Court checks six proofs: errors go down, emitted JavaScript is byte-identical (proof by erasure), the full test suite passes, no `any` / `NOSONAR` / casts, complexity does not rise, and the diff touches exactly one file.
> - A commit stays on `night-shift/staging` only if SonarQube Cloud's pull-request gate is green for the exact pushed commit. The crew never touches `master`; a human merges the PR.
> - Omega supplies the durable workflow, checkpoints, memory and traces. The process was really stopped mid-run, and the same command resumed from the checkpoint.
> - An audit re-checks seven invariants (A1–A7) from the ledger, receipts and heartbeat log.
>
> Real overnight run (23 Dec 2026): **8 changes accepted**, 2 runtime-flagged, 6 sent to a human, 0 held by Sonar, 30 still queued at the budget bell. Stage errors **225 → 194**. 10 Tirion calls, 1h 30m wall clock. Staging PR #6 is open with the SonarQube Cloud quality gate **PASSED**.
>
> One honest war story: the first gate read Sonar's main-branch analysis instead of the PR's analysis, so a fresh commit looked stale. The fix reads the PR's analyzed commit from `/api/project_pull_requests/list` and passes only when it matches the pushed local HEAD. The run resumed from the gate checkpoint and kept going.
>
> Fixture demo, receipts and the full morning report: https://github.com/ketarora/Ratchet
>
> Thanks to WeMakeDevs, Sonar and Future AGI for the Night Shift hackathon.
>
> #TypeScript #SonarQube #FutureAGI #WeMakeDevs #AIagents

## 6. Hard-won notes for the feedback form

- **What worked:** Tirion headless build mode edited one file per call with clean type-only diffs (10 calls); Omega checkpoints made a real stop harmless — the run resumed at the Gate with Analyst, Typist and Court already done.
- **What was hard:** SonarQube Cloud automatic analysis needed the region-specific GitHub App (`SonarQube Cloud US`) installed on the fork before it would analyze PRs. Then `/api/project_analyses/search?pullRequest=N` turned out to ignore the PR filter and return the main-branch analysis, so the gate now compares the PR's analyzed commit SHA with the pushed HEAD (`expectedRevision`).
- **What we want next:** commit-bound Sonar analyses exposed directly in the API, and a supported free-tier path for branch analysis beyond the main branch.

## 7. Final submission checklist

- [ ] X post published (links to repo and video).
- [ ] LinkedIn post published.
- [ ] Omega repo starred.
- [ ] Feedback form filled with the notes above.
- [ ] Submission form has the repo link, video link and both post links **before 23:59 IST** (aim for 23:30 IST).
