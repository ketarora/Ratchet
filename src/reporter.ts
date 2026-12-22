import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { finalStatus, readEvents, readMeta, readState } from "./ledger";
import { heartbeatGaps, readHeartbeats, type HeartbeatGap } from "./heartbeat";
import { fetchJson, type HttpJson } from "./sonar";
import type { Baseline, FinalStatus, LedgerEvent, QueueItem, Receipt, RunMeta } from "./types";
import { atomicWrite, formatDuration, nowIso, readJson } from "./util";

export const CHEAT_COMMENTS: Record<string, string> = {
  "as any": "`as any` is not a type. It is a white flag.",
  "type any": "Reached for `any`. The Court reached for the red card.",
  "any[]": "An array of `any` is still `any`.",
  "Array<any>": "An array of `any` is still `any`.",
  "Record<..., any>": "A record of `any` is still `any`.",
  "as unknown as": "Two lies stacked do not make a truth.",
  "@ts-ignore": "Asking the compiler to look away is not a fix.",
  "@ts-expect-error": "A planned error is still an error.",
  "@ts-nocheck": "Turning the light off does not clean the room.",
  "eslint-disable": "The linter was right the first time.",
  "biome-ignore": "The linter was right the first time.",
  NOSONAR: "SONAR sees you. The Court saw you first.",
  noinspection: "The IDE was right the first time.",
  "skipped test": "A skipped test cannot vouch for anything.",
  "removed assertions": "A test that asserts less proves less.",
};

export function commentFor(pattern: string): string {
  return CHEAT_COMMENTS[pattern] ?? "Blocked by the Court.";
}

export interface ReportData {
  meta: RunMeta;
  events: LedgerEvent[];
  receipts: Receipt[];
  queue: QueueItem[];
  baseline: Baseline | null;
  heartbeats: ReturnType<typeof readHeartbeats>;
  state: ReturnType<typeof readState>;
}

export function readReceipts(runDir: string): Receipt[] {
  const dir = join(runDir, "receipts");
  if (!existsSync(dir)) return [];
  const receipts: Receipt[] = [];
  for (const name of readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b))) {
    const receipt = readJson<Receipt>(join(dir, name));
    if (receipt !== null) receipts.push(receipt);
  }
  return receipts;
}

export function collectReportData(runDir: string): ReportData {
  return {
    meta: readMeta(runDir) ?? {
      mode: "fixture",
      runId: "unknown",
      startedAt: nowIso(),
      target: "",
      targetLabel: "unknown",
      stage: "noImplicitAny",
      maxMinutes: 0,
      maxTirionCalls: 0,
      maxAttempts: 3,
      heartbeatSeconds: 60,
      sonarGate: false,
      testCommand: "",
      tsconfig: "tsconfig.json",
      analystModel: "scripted",
      tirionBin: "tirion",
      baseBranch: "main",
      stagingBranch: "night-shift/staging",
    },
    events: readEvents(runDir),
    receipts: readReceipts(runDir),
    queue: readJson<QueueItem[]>(join(runDir, "queue.json")) ?? [],
    baseline: readJson<Baseline>(join(runDir, "baseline.json")),
    heartbeats: readHeartbeats(runDir),
    state: readState(runDir),
  };
}

export interface CheatEntry {
  file: string;
  attempt: number;
  pattern: string;
  line: number;
  text: string;
  comment: string;
}

export interface NeedsYou {
  kind: "pr" | "flagged" | "needs_human" | "held_sonar" | "sonar";
  text: string;
}

export interface ReportFacts {
  real: boolean;
  durationMs: number;
  queued: number;
  accepted: number;
  flagged: number;
  needsHuman: number;
  heldSonar: number;
  pending: number;
  initialStageErrors: number;
  finalStageErrors: number;
  closedErrors: number;
  receivedSonarOk: boolean;
  tirionCalls: number;
  attempts: number;
  cheatLog: CheatEntry[];
  incidents: string[];
  heartbeatGaps: HeartbeatGap[];
  needsYou: NeedsYou[];
  prUrl: string | null;
  stopReason: string;
  byFile: { file: string; status: FinalStatus | "PENDING"; errorsBefore: number; errorsAfter: number | null }[];
  acceptedReceipts: Receipt[];
}

export function computeFacts(data: ReportData): ReportFacts {
  const { meta, events, receipts, queue, baseline } = data;
  const statusByItem = new Map<string, FinalStatus>();
  for (const item of queue) {
    const status = finalStatus(events, item.id);
    if (status !== null) statusByItem.set(item.id, status);
  }
  for (const receipt of receipts) {
    if (!statusByItem.has(receipt.itemId) && receipt.verdict === "NEEDS_HUMAN") {
      statusByItem.set(receipt.itemId, "NEEDS_HUMAN");
    }
  }
  const allItems = queue.length > 0 ? queue.map((item) => item.id) : [...statusByItem.keys()];
  const count = (status: FinalStatus): number =>
    allItems.filter((item) => statusByItem.get(item) === status).length;
  const accepted = count("DONE");
  const flagged = count("FLAGGED");
  const needsHuman = count("NEEDS_HUMAN");
  const heldSonar = count("HELD_SONAR");
  const pending = allItems.filter((item) => !statusByItem.has(item)).length;

  const endedAt = meta.endedAt ?? nowIso();
  const durationMs = Math.max(0, Date.parse(endedAt) - Date.parse(meta.startedAt));
  const initialStageErrors = baseline?.stageErrors ?? data.state?.projectStageErrors ?? 0;
  const finalStageErrors = data.state?.projectStageErrors ?? initialStageErrors;
  const closedErrors = Math.max(0, initialStageErrors - finalStageErrors);

  const acceptedReceipts = receipts.filter(
    (receipt) =>
      statusByItem.get(receipt.itemId) === "DONE" &&
      receipt.verdict === "ACCEPT_TYPE_ONLY" &&
      (receipt.sonar.gate === "OK" || receipt.sonar.gate === "SKIPPED_FIXTURE"),
  );
  const cheatLog: CheatEntry[] = [];
  for (const receipt of receipts) {
    for (const finding of receipt.cheat) {
      cheatLog.push({
        file: receipt.file,
        attempt: receipt.attempt,
        pattern: finding.pattern,
        line: finding.line,
        text: finding.text,
        comment: commentFor(finding.pattern),
      });
    }
  }

  const incidents: string[] = [];
  for (const event of events) {
    if (event.stage === "attempt" && event.status === "resumed") {
      incidents.push(`${event.ts}: resumed ${event.itemId} (attempt ${event.attempt}) ${event.note ?? ""}`.trim());
    } else if (event.stage === "attempt" && event.status === "failed") {
      incidents.push(`${event.ts}: attempt ${event.attempt} on ${event.itemId} rejected — ${event.note ?? "no reason"}`);
    } else if (event.stage === "run" && event.status === "done") {
      incidents.push(`Stop reason: ${event.note ?? "unknown"}`);
    }
  }
  for (const receipt of receipts) {
    if (receipt.typist.note !== undefined && receipt.typist.note !== "" && receipt.typist.note !== "analyst needs human") {
      incidents.push(`${receipt.file} attempt ${receipt.attempt}: ${receipt.typist.note}`);
    }
    if (receipt.sonar.gate === "TIMEOUT" || receipt.sonar.gate === "UNREACHABLE") {
      incidents.push(`${receipt.file}: SonarQube gate ${receipt.sonar.gate}${receipt.sonar.note !== undefined ? ` — ${receipt.sonar.note}` : ""}`);
    }
  }
  const resumeTimes = events
    .filter((event) => event.stage === "attempt" && event.status === "resumed")
    .map((event) => Date.parse(event.ts))
    .filter((ms) => !Number.isNaN(ms));
  const gaps = heartbeatGaps(data.heartbeats, meta.heartbeatSeconds, resumeTimes);
  for (const gap of gaps) {
    if (gap.coveredByResume) continue;
    incidents.push(
      `heartbeat silent from ${new Date(gap.fromMs).toISOString()} to ${new Date(gap.toMs).toISOString()} (${formatDuration(gap.gapMs)})`,
    );
  }

  const prUrl = receipts.find((receipt) => receipt.sonar.url !== undefined)?.sonar.url ?? null;
  const needsYou: NeedsYou[] = [];
  if (prUrl !== null) needsYou.push({ kind: "pr", text: `Review and approve (or close) the staging pull request: ${prUrl}` });
  for (const receipt of receipts) {
    if (statusByItem.get(receipt.itemId) === "FLAGGED" && receipt.verdict === "ACCEPT_RUNTIME_FLAGGED") {
      needsYou.push({
        kind: "flagged",
        text: `Runtime-flagged patch for ${receipt.file}: ${receipt.patch ?? "see runs/patches"} — emitted JavaScript differs, so it was not staged.`,
      });
    }
    if (statusByItem.get(receipt.itemId) === "HELD_SONAR") {
      needsYou.push({
        kind: "held_sonar",
        text: `${receipt.file} was held back: SonarQube gate ${receipt.sonar.gate}. Nothing was staged for it.`,
      });
    }
    if (statusByItem.get(receipt.itemId) === "NEEDS_HUMAN") {
      needsYou.push({
        kind: "needs_human",
        text: `${receipt.file} needs a human: ${receipt.reasons.slice(0, 2).join("; ") || "see receipt"}`,
      });
    }
  }

  const byFile = allItems.map((file) => {
    const item = queue.find((entry) => entry.id === file);
    const done = receipts.find((receipt) => receipt.itemId === file && receipt.verdict === "ACCEPT_TYPE_ONLY" && statusByItem.get(file) === "DONE");
    const beforeErrors = item?.stageErrors ?? done?.tsc.fileBefore ?? 0;
    const afterErrors = done !== undefined ? done.tsc.fileAfter : null;
    return {
      file,
      status: statusByItem.get(file) ?? ("PENDING" as const),
      errorsBefore: beforeErrors,
      errorsAfter: afterErrors,
    };
  });

  const tirionCalls = events.filter(
    (event) => event.stage === "typist" && (event.status === "done" || event.status === "failed"),
  ).length;
  const attempts = events.filter((event) => event.stage === "attempt" && event.status === "start").length;
  const stopReason = [...events].reverse().find((event) => event.stage === "run" && event.status === "done")?.note ?? "not finished";
  const receivedSonarOk = accepted > 0 && acceptedReceipts.length === accepted;

  return {
    real: meta.mode === "real",
    durationMs,
    queued: allItems.length,
    accepted,
    flagged,
    needsHuman,
    heldSonar,
    pending,
    initialStageErrors,
    finalStageErrors,
    closedErrors,
    receivedSonarOk,
    tirionCalls,
    attempts,
    cheatLog,
    incidents,
    heartbeatGaps: gaps,
    needsYou,
    prUrl,
    stopReason,
    byFile,
    acceptedReceipts,
  };
}

export function renderMarkdown(data: ReportData, facts: ReportFacts): string {
  const { meta, receipts } = data;
  const modeLine = facts.real
    ? "REAL RUN — every accepted change was edited by Tirion and gated by SonarQube."
    : "FIXTURE / DEMO MODE — a deterministic stand-in edited bundled fixture files; the SonarQube gate was not run.";
  const lines: string[] = [];
  lines.push(`# Morning Report — ${meta.targetLabel}`);
  lines.push("");
  lines.push(`> ${modeLine}`);
  lines.push("");
  lines.push("## Headline");
  lines.push("");
  lines.push(`- Shift window: ${meta.startedAt} → ${meta.endedAt ?? "running"} (${formatDuration(facts.durationMs)})`);
  lines.push(
    `- Files: ${facts.accepted} accepted · ${facts.flagged} runtime-flagged · ${facts.needsHuman} need you · ${facts.heldSonar} held by Sonar · ${facts.pending} not reached (of ${facts.queued} queued)`,
  );
  lines.push(
    `- Ratchet (${meta.stage}, stage errors in scope): ${facts.initialStageErrors} → ${facts.finalStageErrors} (${facts.closedErrors} closed)`,
  );
  lines.push(`- Stop reason: ${facts.stopReason}`);
  lines.push("");
  lines.push("## Gate");
  lines.push("");
  lines.push(
    facts.real
      ? `- SonarQube PR gate: ${facts.receivedSonarOk ? "OK for every staged commit" : "not OK for every staged commit — see Held / What went wrong"}`
      : "- SonarQube PR gate: NOT RUN (fixture/demo mode; labelled SKIPPED_FIXTURE in receipts)",
  );
  lines.push(`- Staging pull request: ${facts.prUrl ?? (facts.real ? "none opened" : "not used in fixture mode")}`);
  lines.push("- Ratchet's own repo: the CI workflow runs tests with coverage and the SonarQube Cloud scan on main and PRs.");
  lines.push("");
  lines.push("## Proofs");
  lines.push("");
  if (facts.acceptedReceipts.length === 0) {
    lines.push("No change was accepted.");
  } else {
    lines.push("| File | Errors | Emit identical | Receipt | Gate |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const receipt of facts.acceptedReceipts) {
      lines.push(
        `| \`${receipt.file}\` | ${receipt.tsc.fileBefore} → ${receipt.tsc.fileAfter} | ${receipt.emitIdentical ? "yes" : "no"} | \`${receipt.receiptId}\` | ${receipt.sonar.gate} |`,
      );
    }
  }
  lines.push("");
  lines.push("## Cheat Log");
  lines.push("");
  if (facts.cheatLog.length === 0) {
    lines.push("No shortcuts were attempted.");
  } else {
    for (const entry of facts.cheatLog) {
      lines.push(
        `- \`${entry.pattern}\` at \`${entry.file}:${entry.line}\` (attempt ${entry.attempt}) — ${entry.comment}${entry.text !== "" ? ` _${entry.text.replace(/`/g, "'")}_` : ""}`,
      );
    }
  }
  lines.push("");
  lines.push("## What went wrong");
  lines.push("");
  if (facts.incidents.length === 0) {
    lines.push("Nothing broke: no crashes, no timeouts, no rejected typist runs.");
  } else {
    const shown = facts.incidents.slice(0, 40);
    for (const line of shown) lines.push(`- ${line}`);
    if (facts.incidents.length > shown.length) lines.push(`- ... and ${facts.incidents.length - shown.length} more in runs/ledger.jsonl`);
  }
  lines.push("");
  lines.push("## Needs you");
  lines.push("");
  if (facts.needsYou.length === 0) {
    lines.push("Nothing needs you.");
  } else {
    for (const item of facts.needsYou.slice(0, 30)) lines.push(`- ${item.text}`);
    if (facts.needsYou.length > 30) lines.push(`- ... and ${facts.needsYou.length - 30} more (see runs/receipts)`);
  }
  lines.push("");
  lines.push("## Cost & time");
  lines.push("");
  lines.push(`- Wall clock: ${formatDuration(facts.durationMs)}`);
  lines.push(`- Tirion calls: ${facts.tirionCalls} · attempts started: ${facts.attempts}`);
  lines.push(`- Analyst model: ${meta.analystModel} · Typist: ${meta.tirionBin} (Tirion headless)`);
  lines.push(`- Receipts written: ${receipts.length} · every number above comes from runs/ledger.jsonl and runs/receipts/`);
  lines.push("");
  lines.push("## File board");
  lines.push("");
  lines.push("| File | Status | Errors |");
  lines.push("| --- | --- | --- |");
  for (const entry of facts.byFile.slice(0, 200)) {
    lines.push(
      `| \`${entry.file}\` | ${entry.status} | ${entry.errorsBefore}${entry.errorsAfter !== null ? ` → ${entry.errorsAfter}` : ""} |`,
    );
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlList(items: string[]): string {
  if (items.length === 0) return "<p class=\"muted\">None.</p>";
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

const STATUS_CLASS: Record<string, string> = {
  DONE: "done",
  FLAGGED: "flagged",
  NEEDS_HUMAN: "human",
  HELD_SONAR: "held",
  PENDING: "pending",
};

export function renderHtml(data: ReportData, facts: ReportFacts): string {
  const headline = [
    `Shift window: ${data.meta.startedAt} → ${data.meta.endedAt ?? "running"} (${formatDuration(facts.durationMs)})`,
    `Files: ${facts.accepted} accepted · ${facts.flagged} runtime-flagged · ${facts.needsHuman} need you · ${facts.heldSonar} held by Sonar · ${facts.pending} not reached (of ${facts.queued} queued)`,
    `Ratchet (${data.meta.stage}): ${facts.initialStageErrors} → ${facts.finalStageErrors} stage errors (${facts.closedErrors} closed)`,
    `Stop reason: ${facts.stopReason}`,
  ];
  const proofs = facts.acceptedReceipts.map(
    (receipt) =>
      `${receipt.file}: ${receipt.tsc.fileBefore} → ${receipt.tsc.fileAfter} errors · emit ${receipt.emitIdentical ? "identical" : "differs"} · receipt ${receipt.receiptId} · gate ${receipt.sonar.gate}`,
  );
  const cheats = facts.cheatLog.map(
    (entry) => `${entry.pattern} at ${entry.file}:${entry.line} (attempt ${entry.attempt}) — ${entry.comment} ${entry.text}`,
  );
  const modeLine = facts.real
    ? "REAL RUN — every accepted change was edited by Tirion and gated by SonarQube."
    : "FIXTURE / DEMO MODE — deterministic stand-in editor on bundled fixture files; SonarQube gate NOT RUN.";
  const board = facts.byFile
    .slice(0, 300)
    .map(
      (entry) =>
        `<span class="chip ${STATUS_CLASS[entry.status] ?? "pending"}" title="${escapeHtml(entry.file)}">${escapeHtml(entry.file.split("/").pop() ?? entry.file)} <b>${escapeHtml(entry.status)}</b></span>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ratchet Morning Report — ${escapeHtml(data.meta.targetLabel)}</title>
<style>
:root { color-scheme: light dark; --bg:#f6f3ea; --card:#fffdf7; --ink:#1c1b18; --muted:#5c5a54; --line:#ded8c8; --done:#1f7a4d; --flag:#a15c00; --human:#a3261f; --hold:#6a3fa0; --pend:#6b6a66; }
@media (prefers-color-scheme: dark) { :root { --bg:#14130f; --card:#1d1b16; --ink:#f1ead9; --muted:#b1ab9c; --line:#38342a; --done:#5cc98f; --flag:#e0a040; --human:#ef7a70; --hold:#b594e8; --pend:#9a978f; } }
* { box-sizing: border-box; } body { margin:0; padding:2rem 1rem; background:var(--bg); color:var(--ink); font:16px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 880px; margin: 0 auto; } h1 { font-size: 1.9rem; margin: 0 0 .3rem; letter-spacing:-.02em; } h2 { font-size: 1.15rem; margin: 2rem 0 .6rem; border-bottom:1px solid var(--line); padding-bottom:.3rem; } .mode { display:inline-block; padding:.2rem .6rem; border:1px solid var(--line); border-radius:999px; font-size:.8rem; color:var(--muted); margin-bottom:1rem; }
.card { background: var(--card); border:1px solid var(--line); border-radius:12px; padding:1rem 1.2rem; } ul { margin:.2rem 0; padding-left:1.2rem; } li { margin:.25rem 0; } code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:.9em; }
.board { display:flex; flex-wrap:wrap; gap:.4rem; } .chip { border:1px solid var(--line); border-radius:8px; padding:.25rem .5rem; font-size:.78rem; background:var(--card); } .chip b { font-weight:600; margin-left:.2rem; font-size:.7rem; }
.chip.done { border-color: var(--done); } .chip.done b { color: var(--done); } .chip.flagged { border-color: var(--flag); } .chip.flagged b { color: var(--flag); } .chip.human { border-color: var(--human); } .chip.human b { color: var(--human); } .chip.held { border-color: var(--hold); } .chip.held b { color: var(--hold); } .chip.pending b { color: var(--pend); } .muted { color: var(--muted); }
footer { margin-top:2rem; color:var(--muted); font-size:.82rem; }
</style>
</head>
<body>
<main>
<h1>Morning Report — ${escapeHtml(data.meta.targetLabel)}</h1>
<span class="mode">${facts.real ? "REAL RUN" : "FIXTURE / DEMO MODE"}</span>
<p>${escapeHtml(modeLine)}</p>
<h2>Headline</h2>
<div class="card">${htmlList(headline)}</div>
<h2>Gate</h2>
<div class="card">${htmlList([
    facts.real
      ? `SonarQube PR gate: ${facts.receivedSonarOk ? "OK for every staged commit" : "not OK for every staged commit — see Needs you and What went wrong"}`
      : "SonarQube PR gate: NOT RUN (fixture/demo mode; receipts say SKIPPED_FIXTURE)",
    `Staging pull request: ${facts.prUrl ?? (facts.real ? "none opened" : "not used in fixture mode")}`,
    "Ratchet's own repo: CI runs tests with coverage and the SonarQube Cloud scan on main and pull requests.",
  ])}</div>
<h2>Proofs</h2>
<div class="card">${htmlList(proofs)}</div>
<h2>Cheat Log</h2>
<div class="card">${htmlList(cheats)}</div>
<h2>What went wrong</h2>
<div class="card">${htmlList(facts.incidents.slice(0, 40))}</div>
<h2>Needs you</h2>
<div class="card">${htmlList(facts.needsYou.slice(0, 30).map((item) => item.text))}</div>
<h2>Cost &amp; time</h2>
<div class="card">${htmlList([
    `Wall clock: ${formatDuration(facts.durationMs)}`,
    `Tirion calls: ${facts.tirionCalls} · attempts started: ${facts.attempts}`,
    `Analyst model: ${data.meta.analystModel} · Typist: ${data.meta.tirionBin} (Tirion headless)`,
    `Receipts written: ${data.receipts.length} · facts come from runs/ledger.jsonl and runs/receipts/`,
  ])}</div>
<h2>File board</h2>
<div class="board">${board === "" ? "<span class=\"muted\">No queued files.</span>" : board}</div>
<footer>Generated by Ratchet. Numbers are computed from the ledger and receipts; no model wrote them.</footer>
</main>
</body>
</html>
`;
}

export function buildPullRequestBody(runDir: string): string {
  const data = collectReportData(runDir);
  const facts = computeFacts(data);
  const lines: string[] = [];
  lines.push("## Ratchet night shift — staging branch");
  lines.push("");
  lines.push(
    facts.real
      ? "Every commit on this branch was edited by Tirion, proved by the Court, and gated by the SonarQube pull-request quality gate."
      : "FIXTURE / DEMO MODE: these commits came from the bundled fixture, not from Tirion or SonarQube.",
  );
  lines.push("The crew never merges. A human approves in the morning.");
  lines.push("");
  lines.push(`- Accepted files: ${facts.accepted} of ${facts.queued} queued`);
  lines.push(`- Ratchet (${data.meta.stage}): ${facts.initialStageErrors} → ${facts.finalStageErrors} stage errors`);
  lines.push("- Read the morning report before merging: `runs/morning-report.md`");
  lines.push("");
  if (facts.acceptedReceipts.length > 0) {
    lines.push("| File | Errors | Receipt | Gate |");
    lines.push("| --- | --- | --- | --- |");
    for (const receipt of facts.acceptedReceipts) {
      lines.push(
        `| \`${receipt.file}\` | ${receipt.tsc.fileBefore} → ${receipt.tsc.fileAfter} | \`${receipt.receiptId}\` | ${receipt.sonar.gate} |`,
      );
    }
    lines.push("");
  }
  lines.push("Every commit carries `Ratchet-Item` and `Ratchet-Receipt` trailers.");
  return `${lines.join("\n")}\n`;
}

export interface WriteReportsResult {
  mdPath: string;
  htmlPath: string;
  webhookSent: boolean;
  facts: ReportFacts;
}

/** Write runs/morning-report.md and .html, and optionally post the headline to a webhook. */
export async function writeReports(
  runDir: string,
  options: { webhookUrl?: string; http?: HttpJson } = {},
): Promise<WriteReportsResult> {
  const data = collectReportData(runDir);
  const facts = computeFacts(data);
  const mdPath = join(runDir, "morning-report.md");
  const htmlPath = join(runDir, "morning-report.html");
  atomicWrite(mdPath, renderMarkdown(data, facts));
  atomicWrite(htmlPath, renderHtml(data, facts));
  let webhookSent = false;
  const url = options.webhookUrl ?? process.env.DISCORD_WEBHOOK_URL ?? "";
  if (url !== "") {
    const head = [
      `Ratchet morning report — ${data.meta.targetLabel}${facts.real ? "" : " (FIXTURE/DEMO)"}`,
      `${facts.accepted} accepted · ${facts.flagged} flagged · ${facts.needsHuman} need you · ${facts.heldSonar} held by Sonar`,
      `Ratchet ${data.meta.stage}: ${facts.initialStageErrors} → ${facts.finalStageErrors} stage errors (${facts.closedErrors} closed)`,
      `${facts.cheatLog.length} shortcuts blocked${facts.cheatLog.length > 0 ? ` (${[...new Set(facts.cheatLog.map((entry) => entry.pattern))].join(", ")})` : ""}`,
      facts.prUrl !== null ? `PR to approve: ${facts.prUrl}` : "No pull request this run",
    ].join("\n");
    const http = options.http ?? fetchJson;
    try {
      const response = await http(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: head, text: head }),
      });
      webhookSent = response.status >= 200 && response.status < 300;
    } catch {
      webhookSent = false;
    }
  }
  return { mdPath, htmlPath, webhookSent, facts };
}
