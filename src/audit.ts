import { existsSync } from "node:fs";
import { join } from "node:path";
import { git } from "./git";
import { heartbeatGaps, readHeartbeats } from "./heartbeat";
import { finalStatus, readEvents, readMeta } from "./ledger";
import { readReceipts } from "./reporter";
import type { Baseline, Receipt } from "./types";
import { formatDuration, readJson } from "./util";

export interface AuditResult {
  ok: boolean;
  violations: string[];
  notes: string[];
}

export interface AuditOptions {
  targetDir?: string;
  checkGit?: boolean;
}

function trailerItems(text: string): string[] {
  const items: string[] = [];
  const prefix = "Ratchet-Item:";
  for (const body of text.split("\u0000")) {
    for (const line of body.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith(prefix)) continue;
      const item = trimmed.slice(prefix.length).trim();
      if (item !== "") items.push(item);
    }
  }
  return items;
}

/** Verify invariants A1-A7 from the runbook against runs/ (and the target repo when available). */
export function runAudit(runDir: string, options: AuditOptions = {}): AuditResult {
  const violations: string[] = [];
  const notes: string[] = [];
  const meta = readMeta(runDir);
  if (meta === null) return { ok: false, violations: ["meta: run-meta.json is missing"], notes };
  const events = readEvents(runDir);
  const receipts = readReceipts(runDir);
  const baseline = readJson<Baseline>(join(runDir, "baseline.json"));
  const targetDir = options.targetDir ?? meta.target;
  const checkGit = options.checkGit ?? true;

  // A1: no (item, stage, attempt, base) has two done events.
  const doneCounts = new Map<string, number>();
  for (const event of events) {
    if (event.idemKey !== undefined && event.status === "done") {
      doneCounts.set(event.idemKey, (doneCounts.get(event.idemKey) ?? 0) + 1);
    }
  }
  for (const [key, count] of doneCounts) {
    if (count > 1) violations.push(`A1: ${count} done events share idempotency key ${key.slice(0, 12)}`);
  }

  const items = new Set<string>();
  for (const event of events) if (event.itemId !== "run") items.add(event.itemId);
  const doneItems = [...items].filter((item) => finalStatus(events, item) === "DONE");

  // A2 (ledger side): every DONE item has a receipt with ACCEPT_TYPE_ONLY and an accepted gate.
  const acceptedReceipts: Receipt[] = [];
  for (const item of doneItems) {
    const candidates = receipts.filter((receipt) => receipt.itemId === item && receipt.verdict === "ACCEPT_TYPE_ONLY");
    const accepted = [...candidates]
      .reverse()
      .find(
        (receipt) =>
          receipt.sonar.gate === "OK" || (meta.mode === "fixture" && receipt.sonar.gate === "SKIPPED_FIXTURE"),
      );
    if (accepted === undefined) {
      const last = candidates.at(-1);
      violations.push(
        `A2: ${item} is DONE without a receipt that is ACCEPT_TYPE_ONLY with an accepted gate (${last?.sonar.gate ?? "no receipt"})`,
      );
    } else {
      acceptedReceipts.push(accepted);
    }
  }
  if (meta.mode === "real" && !meta.sonarGate) violations.push("A2: real run finished with the SonarQube gate disabled");
  if (meta.mode === "fixture") {
    notes.push("fixture/demo mode: receipts label the SonarQube gate SKIPPED_FIXTURE; this is not a real gate result");
  }

  // A3: ratchet metrics stay non-increasing along accepted receipts.
  const ordered = [...acceptedReceipts].sort((a, b) => a.ts.localeCompare(b.ts) || a.file.localeCompare(b.file));
  let previousProject = baseline?.stageErrors ?? (ordered[0]?.tsc.projectBefore ?? 0);
  for (const receipt of ordered) {
    if (receipt.tsc.projectAfter > receipt.tsc.projectBefore) {
      violations.push(
        `A3: ${receipt.file} receipt ${receipt.receiptId} increased project errors (${receipt.tsc.projectBefore} -> ${receipt.tsc.projectAfter})`,
      );
    }
    if (receipt.tsc.projectAfter > previousProject) {
      violations.push(
        `A3: ${receipt.file} receipt ${receipt.receiptId} raised project errors above the previous accepted state (${previousProject} -> ${receipt.tsc.projectAfter})`,
      );
    }
    if (receipt.tsc.fileAfter >= receipt.tsc.fileBefore) {
      violations.push(
        `A3: ${receipt.file} receipt ${receipt.receiptId} did not reduce the file's errors (${receipt.tsc.fileBefore} -> ${receipt.tsc.fileAfter})`,
      );
    }
    previousProject = receipt.tsc.projectAfter;
  }

  // A2/A4 git side.
  const gitUsable =
    existsSync(targetDir) && git(targetDir, ["rev-parse", "--is-inside-work-tree"], { allowFail: true }).status === 0;
  if (checkGit && gitUsable) {
    const stagingLog = git(targetDir, ["log", "--format=%B%x00", meta.stagingBranch], { allowFail: true });
    if (stagingLog.status !== 0) {
      violations.push(`A2: cannot read staging branch ${meta.stagingBranch}`);
    } else {
      const staged = trailerItems(stagingLog.stdout);
      for (const item of staged) {
        if (!doneItems.includes(item)) {
          violations.push(`A2: staging has a commit for ${item}, but the ledger does not mark it DONE`);
        } else if (!acceptedReceipts.some((receipt) => receipt.itemId === item)) {
          violations.push(`A2: staging commit for ${item} has no accepted receipt`);
        }
      }
      for (const item of doneItems) {
        if (!staged.includes(item)) violations.push(`A2: ${item} is DONE, but no staging commit carries its trailer`);
      }
      for (const duplicate of new Set(staged.filter((item, index) => staged.indexOf(item) !== index))) {
        violations.push(`A1: duplicate staging commits for ${duplicate}`);
      }
    }
    const mainLog = git(targetDir, ["log", "--format=%B%x00", meta.baseBranch], { allowFail: true });
    if (mainLog.status === 0 && mainLog.stdout.includes("Ratchet-Item:")) {
      violations.push(`A4: ${meta.baseBranch} contains a Ratchet-Item commit; the crew must never commit to main`);
    }
  } else {
    notes.push("git checks (staging trailers, main untouched) skipped: target repository not available");
  }

  // A5: heartbeat gaps and a finished run window.
  const heartbeats = readHeartbeats(runDir);
  // A pause can end two ways: an in-flight attempt resumes (attempt/resumed), or the process died
  // between items and only the run restarts (run/resumed). Both are recorded resumes (RUNBOOK A5).
  const resumeTimes = events
    .filter((event) => (event.stage === "attempt" || event.stage === "run") && event.status === "resumed")
    .map((event) => Date.parse(event.ts))
    .filter((ms) => !Number.isNaN(ms));
  for (const gap of heartbeatGaps(heartbeats, meta.heartbeatSeconds, resumeTimes)) {
    if (!gap.coveredByResume) {
      violations.push(
        `A5: heartbeat gap of ${formatDuration(gap.gapMs)} (${new Date(gap.fromMs).toISOString()} to ${new Date(gap.toMs).toISOString()}) has no recorded stop/resume`,
      );
    }
  }
  if (heartbeats.length === 0) violations.push("A5: heartbeat.log has no heartbeat lines");
  if (meta.endedAt === undefined) {
    violations.push("A5: run has no endedAt (not finished)");
  } else {
    const startMs = Date.parse(meta.startedAt);
    const endMs = Date.parse(meta.endedAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      violations.push("A5: run window timestamps are invalid");
    } else {
      const eventMs = events.map((event) => Date.parse(event.ts)).filter((ms) => !Number.isNaN(ms));
      if (eventMs.length === 0) violations.push("A5: ledger has no events");
      else if (Math.max(...eventMs) > endMs + 2000) violations.push("A5: ledger has events after endedAt");
      notes.push(`claimed window: ${formatDuration(endMs - startMs)}`);
    }
  }

  // A6: every resume names the point it resumed from.
  for (const event of events) {
    if (event.stage !== "attempt" || event.status !== "resumed") continue;
    const data = event.data as { next?: unknown } | undefined;
    const next = data !== undefined && Array.isArray(data.next) ? data.next : [];
    if (event.note === undefined || event.note.trim() === "" || next.length === 0) {
      violations.push(`A6: resume of ${event.itemId} attempt ${event.attempt} does not name its resume point`);
    }
  }

  // A7: budget caps.
  const tirionCalls = events.filter(
    (event) => event.stage === "typist" && (event.status === "done" || event.status === "failed"),
  ).length;
  if (meta.maxTirionCalls > 0 && tirionCalls > meta.maxTirionCalls) {
    violations.push(`A7: ${tirionCalls} Tirion calls exceeded the cap of ${meta.maxTirionCalls}`);
  }
  if (meta.maxMinutes > 0 && meta.endedAt !== undefined) {
    const minutes = (Date.parse(meta.endedAt) - Date.parse(meta.startedAt)) / 60_000;
    if (minutes > meta.maxMinutes + 1) {
      violations.push(`A7: wall clock ${minutes.toFixed(1)} min exceeded the cap of ${meta.maxMinutes} min`);
    }
  }

  notes.push(
    `items=${items.size} done=${doneItems.length} receipts=${receipts.length} events=${events.length} heartbeats=${heartbeats.length} tirion_calls=${tirionCalls}`,
  );
  return { ok: violations.length === 0, violations, notes };
}
