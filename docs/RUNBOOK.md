# RUNBOOK — the overnight run (Ketan's laptop)

Deadline: **Wed 23 Dec, 23:59 IST**. Plan A: run the night of **Mon 21 → Tue 22 Dec**. Plan B (backup): **Tue 22 → Wed 23 Dec** (start by ~22:30 IST, still leaves Wed evening to check, record and submit).

## 0. One-time setup (≈30 min)

1. **GitHub repos**
   - Create a public, empty repo `ketarora/Ratchet` (no README, no .gitignore).
   - Fork `nestjs/swagger` into `ketarora/swagger` (public fork).
2. **Push Ratchet** (from this workspace `ratchet/`, or from the copy Ketan clones):
   ```bash
   git remote add origin https://github.com/ketarora/Ratchet.git
   git push -u origin main
   ```
3. **Target fork on the laptop**
   ```bash
   git clone https://github.com/ketarora/swagger.git ../swagger
   cd ../swagger && npm ci && npm test        # expect ~929 tests pass in ~60–90 s
   ```
   Leave `../swagger` clean on `master` — the fork's default branch (Ratchet creates `night-shift/staging` itself). Ratchet's default base branch is `main`, so set `RATCHET_BASE_BRANCH=master` in `.env`; preflight fails if base branch and GitHub default branch differ.
4. **SonarQube Cloud** (sign in with GitHub; Free plan):
   - **Region matters.** This account is in the **US region**: the UI and web API are at `https://sonarqube.us` (not `sonarcloud.io`, which is EU). Scanners must get `SONAR_REGION=us` / `sonar.region=us`, and Ratchet needs `SONAR_HOST_URL=https://sonarqube.us`. A token used against the wrong region fails with HTTP 403.
   - Import `ketarora/Ratchet` → project key `ketarora_Ratchet` (matches `sonar-project.properties`; the repo name has a capital R), org `ketarora`.
     In the GitHub repo add secret **`SONAR_TOKEN`** = a SonarQube Cloud user token (My Account → Security). CI (`.github/workflows/ci.yml`) runs tests + coverage + scanner with `sonar.qualitygate.wait=true` on every push/PR to `main`.
   - Import the fork as a second project. Set its **project key to `ketarora_swagger`** (Project settings → Update key) and keep **Automatic Analysis ON** for it. On the Free plan pull-request analysis works only for PRs whose base is the default branch — that is exactly how Ratchet uses it (`night-shift/staging` → `master`).
   - Keep the default **Sonar way** quality gate (Free plan has no custom gates). New-code conditions: ratings A, 100% hotspots reviewed, ≥80% coverage on new code (skipped when no coverage is imported, and for PRs with <20 changed lines), ≤3% duplication. `NOSONAR` is rejected by the Court, never added.
   - If the target PR shows a **security hotspot**, open it in SonarQube Cloud and review it (Safe/Fixed) while the gate is waiting; otherwise a hotspot left unreviewed keeps the gate red until timeout.
5. **Tirion** (the only runtime editor of target code)
   ```bash
   tirion --version
   tirion auth set            # or start `tirion` once and pick a provider/model
   tirion --prompt "Reply with the single word OK"   # smoke test, should answer
   ```
6. **Ratchet on the laptop**
   ```bash
   cd ratchet && npm ci && cp .env.example .env
   ```
   Fill `.env`:
   - `RATCHET_TARGET=/absolute/path/to/swagger`, `RATCHET_BASE_BRANCH=master` (fork default branch)
   - `RATCHET_TEST_CMD=npm test --silent`
   - `SONAR_HOST_URL=https://sonarqube.us` (US region account; EU would be `https://sonarcloud.io`)
   - `SONAR_TOKEN=<SonarQube Cloud user token>`
   - `SONAR_TARGET_PROJECT_KEY=ketarora_swagger`, `SONAR_PROJECT_KEY=ketarora_Ratchet`
   - `GITHUB_TOKEN=<fine-grained PAT limited to ketarora/swagger: Contents + Pull requests read/write>`
   - Optional live Analyst: `OMEGA_LIVE_MODEL=...` (leave empty for the labelled `scripted-analyst (rules-based)`, which needs no key).
   - Budgets: `RATCHET_MAX_MINUTES=600`, `RATCHET_MAX_TIRION_CALLS=120` (raise the call cap to ~180 if you start early; 46 files × up to 3 attempts in scope).
   `.env` is gitignored; never commit it or paste tokens anywhere.
7. **Preflight**
   ```bash
   npm run preflight
   ```
   Expected: `tsc` → baseline errors 283, noImplicitAny errors 223 across 46 queued files; baseline tests exit 0 (~90 s); Tirion version prints; Sonar projects reachable; GitHub push permission true. Fix any `FAIL` before continuing.
8. **Rehearse** (5 min)
   ```bash
   npm run demo:fixture        # FIXTURE / DEMO: 2 accepted, 1 flagged, 2 need you
   npm run verify:fixture      # kills mid-Typist, resumes from checkpoint, audit passes
   ```
   Optional real dry run of one short shift: `npm run run -- --target ../swagger --run-dir runs-rehearsal --max-tirion-calls 2 --max-attempts 1` — inspect `runs-rehearsal/night.log`, the staging PR on GitHub and the Sonar gate result. If you want fresh numbers afterwards, close the PR and delete the remote staging branch (`git push origin --delete night-shift/staging`), then delete `runs-rehearsal/`.

## 1. Launch the night shift

- Laptop on charger; sleep/hibernate off:
  - Windows: `powercfg /change standby-timeout-ac 0` and lid-close action = do nothing.
  - macOS: `caffeinate -s` (stay plugged in).
  - Linux: `systemd-inhibit --what=idle:sleep ...`.
- Start inside `tmux` (or a terminal you will not close), from `ratchet/`:
  ```bash
  npm run run -- --target /absolute/path/to/swagger
  ```
- Note the start time. The runner writes `runs/night.log`, `runs/heartbeat.log` (60 s), `runs/ledger.jsonl`, receipts and patches as it goes. First `npm run audit` will fail until the run ends with `endedAt`; that is expected during the run.
- The run is **real**: no sleeps, no seeded results. If the queue finishes early, the report says so (do not pad). Keep the output; the repo commit of `runs/` happens after the run.

## 2. During the run

Do not touch it. Heartbeat every 60 s. Read-only peek: `tail -f runs/night.log`.

## 3. Pull-the-plug test (record this)

- Fixture (repeatable, keyless): `npm run verify:fixture` — starts `demo:fixture --fresh --slow-ms 5000`, kills the whole process group during the Typist step, resumes, asserts `resumed … from=typist`, Analyst ran once, audit passes.
- Real run (if you want it on video): while `night.log` shows an item in the Typist step, `kill -9` the process (`tsx` runs node in-process when started via `npm run`; if a child survives, `pkill -9 -f "src/cli.ts run"`), then run the **same command** again. The log must show `run_resumed`, `resumed <file> attempt=<n> from=<stage> superstep=<n> kept=<completed>`, and the finished items are skipped. Then `npm run audit`.
- In a real run the resumed attempt is the same attempt (`a<n>`) from its Omega checkpoint; only nodes after the checkpoint's `next` re-run.

## 4. Audit invariants (`npm run audit` — exits non-zero on violation)

- **A1** no `(item, stage, attempt, base)` has two `done` events; no duplicate `Ratchet-Item` commits on staging.
- **A2** every `DONE` item has a receipt with `ACCEPT_TYPE_ONLY` and an accepted gate (`OK`, or `SKIPPED_FIXTURE` only in fixture mode); every staging commit trailer is backed by a DONE item + accepted receipt, and vice versa; a real run with the target gate disabled is a violation.
- **A3** ratchet metrics: along accepted receipts, file errors strictly fall, project stage errors never rise above the previous accepted state or baseline.
- **A4** no `Ratchet-Item:` commit on `main`.
- **A5** `heartbeat.log` exists; every gap > 3× interval is covered (±60 s) by a recorded resume; run has `endedAt`; no ledger event after `endedAt`.
- **A6** every `resumed` event names its resume point (`data.next` non-empty + note).
- **A7** Tirion calls ≤ cap; wall clock ≤ `maxMinutes` (+1 min tolerance).

## 5. After the run (Tue morning)

1. `npm run audit` → must print `AUDIT PASS (A1-A7)`.
2. `npm run report` → re-render `runs/morning-report.md` / `.html`.
3. Look at the staging PR (`https://github.com/ketarora/swagger/pulls`), the SonarQube Cloud dashboards for `ketarora_Ratchet` and `ketarora_swagger`, and the CI scan result on `ketarora/Ratchet`.
4. Update `README.md` ("What is real right now" and "The real overnight run") and `runs/README.md` with the actual numbers from the report; add real CI findings to `docs/SONAR_LOG.md`. Do not edit `night.log`, `ledger.jsonl`, receipts or patches.
5. Commit `runs/` (it contains no secrets) as Ketan Arora; push.
6. Record the 3-minute video from [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## 6. Submit (before Wed 23 Dec 23:59 IST)

- X + LinkedIn posts tagging Sonar, Future AGI and WeMakeDevs; star the Omega repo; fill the feedback form.
- Backup plan: if the real run did not complete, start a fresh one on Tue night (≤ 22:30 IST) or Wed morning with `RATCHET_MAX_MINUTES=300`, `RATCHET_MAX_TIRION_CALLS=60` and `--run-dir runs` after moving the old run to `runs/attempt-1/`.
