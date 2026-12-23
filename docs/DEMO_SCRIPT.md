# Ratchet — Camera Script / Teleprompter

Total length: **03:03** (183.4 s) · 8 scenes · 1920×1080 · English narration.

## How to record (5 minutes)

1. Open `ratchet-demo-track.mp4` in a player (it already has the visuals, captions and a draft AI voice).
2. Use a quiet room and earphones or your phone as a mic. Keep the phone/earbud mic 15–20 cm from your mouth.
3. Read **bold** lines below at a calm pace, matching the time windows. You do not need to match the draft voice word-perfect — keep it close so captions stay aligned.
4. Record audio only (Voice Recorder / phone recorder). Aim for about **03:03**.
5. Merge your voice over the video (PowerShell, from the folder with the files):

   ```powershell
   .\merge-voice.ps1 -AudioPath .\my-voice.m4a
   ```

   This writes `ratchet-final-submission.mp4` (1080p video + your voice, loudness-normalised). Check the first 10 seconds before uploading.

Tip: watch the film once with the draft voice first. Then record in two halves if you want (0:00–1:31 and 1:31–end) and merge the two recordings.

---

## Scene-by-scene script

### 00:00–00:08 · Scene 01/08 — Title card — RATCHET

**On screen:** Logo, tagline, `"noImplicitAny": false → true · you: asleep`, footer "Built with Tirion · Orchestrated on Omega · Verified by SonarQube Cloud".

**Say:**

> *(from 00:00)* **You want to turn on noImplicitAny in a legacy TypeScript codebase.**
> *(from 00:04)* **You do not want to babysit it overnight.**
> *(from 00:06)* **Meet Ratchet.**

*Delivery:* Start strong. Slow down on "Meet Ratchet." Pause one beat after it.

### 00:08–00:27 · Scene 02/08 — The shift — 303 files / 46 queued / 225 errors / 929 tests

**On screen:** Stat tiles + dependency-depth DAG panel (production first, leaves first).

**Say:**

> *(from 00:08)* **Ratchet takes a strictness stage, maps the dependency graph, and works one file at a time, leaves first.**
> *(from 00:14)* **On a fork of NestJS Swagger, 303 files were in scope.**
> *(from 00:18)* **46 had noImplicitAny errors: 225 errors in total, on top of a green suite of 929 tests.**

*Delivery:* Say the numbers clearly: "303 files", "46", "225 errors", "929 tests".

### 00:27–00:54 · Scene 03/08 — The crew — Analyst → Typist → Court → Gate

**On screen:** Four-step pipeline + six Court proofs P1–P6.

**Say:**

> *(from 00:27)* **Each file runs as a durable Omega workflow.**
> *(from 00:30)* **An Analyst decides: proceed, or needs human.**
> *(from 00:33)* **Tirion, Sonar's coding agent, makes one small type-only edit.**
> *(from 00:37)* **Then a deterministic Court checks six proofs: errors go down; emitted JavaScript is byte-identical; tests still pass; no cheats; complexity does not rise; and the diff touches exactly one file.**
> *(from 00:50)* **LLM proposes.**
> *(from 00:52)* **Code disposes.**

*Delivery:* Punch the last line: "LLM proposes. Code disposes." (It is the heading, say it after describing the steps or before — either works.)

### 00:54–01:16 · Scene 04/08 — Proof by erasure

**On screen:** Code block: transpile before/after, sha256 match `bb2ed239…dfa8d6ef`; fixture card clearly marked FIXTURE / DEMO.

**Say:**

> *(from 00:54)* **Proof by erasure is the heart of it.**
> *(from 00:56)* **Compile the file before and after with types stripped.**
> *(from 00:59)* **If the JavaScript is byte-identical, runtime behaviour did not change.**
> *(from 01:04)* **In the labelled fixture demo: two files accepted, one runtime-affecting edit flagged and quarantined as a patch, and two sent to a human.**
> *(from 01:11)* **One used eval.**
> *(from 01:13)* **Another tried to sneak in any three times.**

*Delivery:* Say "FIXTURE / DEMO" clearly when you mention the demo. "Byte-identical" is the key phrase.

### 01:16–01:48 · Scene 05/08 — The real run on nestjs/swagger

**On screen:** Tiles: accepted / flagged / needs human / held by Sonar + error burn-down 225 → 194 + real morning report screenshot.

**Say:**

> *(from 01:16)* **Then the real run on Swagger.**
> *(from 01:18)* **Accepted: 8. Runtime-flagged: 2. Sent to a human: 6. Held by Sonar: 0. Still queued at the bell: 30.**
> *(from 01:29)* **Out of 46 queued files.**
> *(from 01:31)* **noImplicitAny errors went from 225 to 194.**
> *(from 01:35)* **Every accepted file has a receipt, and every commit on staging carries its trailer.**
> *(from 01:40)* **The full dossier is in runs: ledger, receipts, patches, heartbeat, and an interactive morning report.**

*Delivery:* Read the result numbers calmly and truthfully. Do not rush the sentence about receipts and trailers.

### 01:48–02:12 · Scene 06/08 — Pull the plug — resume from the checkpoint

**On screen:** Timeline: Attempt start → Analyst → Typist (KILL −9) → Resume → Court → Gate; Audit A1–A7; Omega Memory graph.

**Say:**

> *(from 01:48)* **I also pulled the plug.**
> *(from 01:50)* **Kill the process in the middle of Typist, restart the same command, and Omega resumes from the last checkpoint.**
> *(from 01:57)* **The Analyst does not run twice.**
> *(from 01:59)* **The ledger stays idempotent.**
> *(from 02:01)* **The audit re-checks seven invariants from disk: A1 to A7.**
> *(from 02:05)* **And Omega Memory passes accepted type signatures and rejection lessons from child files to their parents.**

*Delivery:* This is the trust moment. Emphasise: "kill it mid-Typist, and Omega resumes from the last checkpoint".

### 02:12–02:34 · Scene 07/08 — The gate — SonarQube Cloud

**On screen:** Staging PR #6 with SonarQube Cloud bot "Quality Gate passed"; Ratchet project card 0 issues / 85.8% coverage / gate OK.

**Say:**

> *(from 02:12)* **The crew never touches master.**
> *(from 02:14)* **It writes to night-shift staging, opens a pull request, and waits for a fresh SonarQube Cloud analysis before the gate turns green.**
> *(from 02:21)* **That is pull request 6, with a real quality gate decision.**
> *(from 02:25)* **Ratchet's own repository is checked by SonarQube Cloud too: gate OK, 0 open issues, with tests and coverage uploaded from CI.**

*Delivery:* Say "The crew never touches master." clearly. Emphasise "fresh analysis of the exact commit".

### 02:34–03:03 · Scene 08/08 — Honest limits and close

**On screen:** Four limit cards + closing line + github.com/ketarora/Ratchet.

**Say:**

> *(from 02:34)* **Now the honest limits.**
> *(from 02:36)* **Only the noImplicitAny stage is built.**
> *(from 02:38)* **Files with runtime risk signals like eval, Proxy or Reflect go to a human.**
> *(from 02:43)* **Any edit that changes emitted JavaScript, including decorator metadata, is flagged for review, not merged.**
> *(from 02:50)* **And test and e2e mocks are left for a human.**
> *(from 02:53)* **Ratchet does not replace code review.**
> *(from 02:55)* **It makes the morning review small, ordered, and provable.**
> *(from 02:59)* **Fork it, run the fixture in a minute, and check every receipt.**

*Delivery:* End with a smile on "check every receipt." Hold one second before stopping the recording.

---

## Teleprompter (read-only)

**00:00 — Title card — RATCHET**

You want to turn on noImplicitAny in a legacy TypeScript codebase. You do not want to babysit it overnight. Meet Ratchet.

**00:08 — The shift — 303 files / 46 queued / 225 errors / 929 tests**

Ratchet takes a strictness stage, maps the dependency graph, and works one file at a time, leaves first. On a fork of NestJS Swagger, 303 files were in scope. 46 had noImplicitAny errors: 225 errors in total, on top of a green suite of 929 tests.

**00:27 — The crew — Analyst → Typist → Court → Gate**

Each file runs as a durable Omega workflow. An Analyst decides: proceed, or needs human. Tirion, Sonar's coding agent, makes one small type-only edit. Then a deterministic Court checks six proofs: errors go down; emitted JavaScript is byte-identical; tests still pass; no cheats; complexity does not rise; and the diff touches exactly one file. LLM proposes. Code disposes.

**00:54 — Proof by erasure**

Proof by erasure is the heart of it. Compile the file before and after with types stripped. If the JavaScript is byte-identical, runtime behaviour did not change. In the labelled fixture demo: two files accepted, one runtime-affecting edit flagged and quarantined as a patch, and two sent to a human. One used eval. Another tried to sneak in any three times.

**01:16 — The real run on nestjs/swagger**

Then the real run on Swagger. Accepted: 8. Runtime-flagged: 2. Sent to a human: 6. Held by Sonar: 0. Still queued at the bell: 30. Out of 46 queued files. noImplicitAny errors went from 225 to 194. Every accepted file has a receipt, and every commit on staging carries its trailer. The full dossier is in runs: ledger, receipts, patches, heartbeat, and an interactive morning report.

**01:48 — Pull the plug — resume from the checkpoint**

I also pulled the plug. Kill the process in the middle of Typist, restart the same command, and Omega resumes from the last checkpoint. The Analyst does not run twice. The ledger stays idempotent. The audit re-checks seven invariants from disk: A1 to A7. And Omega Memory passes accepted type signatures and rejection lessons from child files to their parents.

**02:12 — The gate — SonarQube Cloud**

The crew never touches master. It writes to night-shift staging, opens a pull request, and waits for a fresh SonarQube Cloud analysis before the gate turns green. That is pull request 6, with a real quality gate decision. Ratchet's own repository is checked by SonarQube Cloud too: gate OK, 0 open issues, with tests and coverage uploaded from CI.

**02:34 — Honest limits and close**

Now the honest limits. Only the noImplicitAny stage is built. Files with runtime risk signals like eval, Proxy or Reflect go to a human. Any edit that changes emitted JavaScript, including decorator metadata, is flagged for review, not merged. And test and e2e mocks are left for a human. Ratchet does not replace code review. It makes the morning review small, ordered, and provable. Fork it, run the fixture in a minute, and check every receipt.

---

## Files to upload

- `ratchet-final-submission.mp4` — your voice + final visuals (upload to YouTube as Unlisted/Public and use the link in the submission).
- Keep `ratchet-demo-track.mp4` as backup (same visuals + draft AI voice).
- `ratchet-demo.srt` — captions file if you want subtitles on YouTube (captions are already drawn in the video).
