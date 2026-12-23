import type { Heartbeat, HeartbeatGap } from "./heartbeat";
import type { MemorySummary, TraceSummary } from "./memory";
import type { QueueItem, Receipt } from "./types";
import { formatDuration, truncate } from "./util";

export interface DossierCheatItem {
  file: string;
  attempt: number;
  pattern: string;
  line: number;
  text: string;
  comment: string;
}

export interface DossierNeedsItem {
  kind: "pr" | "flagged" | "needs_human" | "held_sonar" | "sonar";
  text: string;
}

export interface DossierFileRow {
  file: string;
  status: string;
  errorsBefore: number;
  errorsAfter: number | null;
}

export interface DossierFactsView {
  real: boolean;
  targetLabel: string;
  stage: string;
  startedAt: string;
  endedAt?: string;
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
  resumes: number;
  cheatCount: number;
  topCheatComment?: string;
  prUrl: string | null;
  stopReason: string;
  analystModel: string;
  tirionBin: string;
  receiptCount: number;
  cheats: DossierCheatItem[];
  incidents: string[];
  needsYou: DossierNeedsItem[];
  acceptedProofs: { file: string; before: number; after: number; emitIdentical: boolean; receiptId: string; gate: string }[];
  heartbeats: Heartbeat[];
  heartbeatGaps: HeartbeatGap[];
  resumeTimesMs: number[];
  byFile: DossierFileRow[];
}

export interface ComicPanel {
  badge: string;
  title: string;
  stat: string;
  caption: string;
  tone: "neutral" | "warn" | "ok" | "accent";
}

export interface DossierNode {
  file: string;
  shortName: string;
  depth: number;
  isTestFile: boolean;
  status: string;
  errorsBefore: number;
  errorsAfter: number | null;
  imports: string[];
  receiptId: string | null;
  emitIdentical: boolean | null;
  emitBefore: string | null;
  emitAfter: string | null;
  sonarGate: string | null;
  analysisKey: string | null;
  complexity: string | null;
  anyCount: string | null;
  reasons: string[];
  patch: string | null;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Deterministic spoken briefing script strictly from computed facts. */
export function buildVoiceScript(
  view: Pick<
    DossierFactsView,
    | "real"
    | "targetLabel"
    | "stage"
    | "durationMs"
    | "queued"
    | "accepted"
    | "flagged"
    | "needsHuman"
    | "heldSonar"
    | "initialStageErrors"
    | "finalStageErrors"
    | "resumes"
    | "cheatCount"
    | "prUrl"
  >,
  memory: MemorySummary,
): string {
  const modeNote = view.real ? "Real night shift complete" : "Fixture demo complete";
  const parts = [
    `${modeNote} on ${view.targetLabel}.`,
    `In ${formatDuration(view.durationMs)}, Ratchet processed ${view.queued} queued files:`,
    `${view.accepted} accepted with proof by erasure,`,
    `${view.flagged} runtime-flagged with patches saved,`,
    `${view.needsHuman} routed to human review,`,
    `and ${view.heldSonar} held by Sonar.`,
    `Stage ${view.stage} errors moved from ${view.initialStageErrors} to ${view.finalStageErrors}.`,
  ];
  if (view.resumes > 0) {
    parts.push(`The crew survived ${view.resumes} crash resume without repeating finished steps.`);
  }
  if (view.cheatCount > 0) {
    parts.push(`Court blocked ${view.cheatCount} shortcut attempts.`);
  }
  if (memory.total > 0) {
    parts.push(`Omega Memory recorded ${memory.semantic} type signatures and ${memory.episodic} lessons.`);
  }
  parts.push(view.prUrl !== null ? "Your staging pull request is ready for morning review." : "No staging pull request was opened.");
  return parts.join(" ");
}

/** 4-panel deterministic Night Shift comic recap driven exclusively by real run metrics. */
export function buildComicPanels(
  view: Pick<
    DossierFactsView,
    | "targetLabel"
    | "queued"
    | "accepted"
    | "flagged"
    | "needsHuman"
    | "heldSonar"
    | "initialStageErrors"
    | "finalStageErrors"
    | "tirionCalls"
    | "attempts"
    | "resumes"
    | "cheatCount"
    | "topCheatComment"
    | "prUrl"
    | "stopReason"
    | "analystModel"
  >,
  memory: MemorySummary,
): ComicPanel[] {
  const panel2: ComicPanel =
    view.resumes > 0
      ? {
          badge: "02 · CRASH SURVIVED",
          title: "Pulled The Plug",
          stat: `${view.resumes} resume${view.resumes === 1 ? "" : "s"}`,
          caption: "Picked up from the exact Omega checkpoint without repeating finished Analyst work.",
          tone: "accent",
        }
      : view.cheatCount > 0
        ? {
            badge: "02 · NIGHT COURT",
            title: "Red Card Issued",
            stat: `${view.cheatCount} blocked`,
            caption: view.topCheatComment ?? "Caught unsafe shortcuts on added lines and sent feedback back to Tirion.",
            tone: "warn",
          }
        : {
            badge: "02 · NIGHT WATCH",
            title: "Clean Discipline",
            stat: `${view.attempts} attempts`,
            caption: `${view.tirionCalls} Tirion runs completed with zero suppression or any-cast violations.`,
            tone: "ok",
          };

  const panel3: ComicPanel = {
    badge: "03 · PROOF & GATE",
    title: "Erasure + Sonar",
    stat: `${view.accepted} sealed`,
    caption:
      memory.total > 0
        ? `TypeScript emit matched byte-for-byte; Omega Memory stored ${memory.total} records across the DAG.`
        : `TypeScript emit matched byte-for-byte under Court P1-P6 before reaching SonarQube.`,
    tone: view.accepted > 0 ? "ok" : "warn",
  };

  const panel4: ComicPanel = {
    badge: "04 · MORNING COFFEE",
    title: "Handover Ready",
    stat: `${view.initialStageErrors} → ${view.finalStageErrors}`,
    caption:
      view.prUrl !== null
        ? `Main stayed untouched. ${view.needsHuman + view.flagged + view.heldSonar} items wait in Needs You alongside your staging PR.`
        : `Main stayed untouched. Stop reason: ${view.stopReason}.`,
    tone: view.heldSonar > 0 || view.needsHuman > 0 ? "warn" : "ok",
  };

  return [
    {
      badge: "01 · CLOCKED IN",
      title: "Shift Started",
      stat: `${view.queued} files`,
      caption: `${view.targetLabel} queued leaf-first (${view.initialStageErrors} stage errors). Model: ${truncate(view.analystModel, 38)}.`,
      tone: "neutral",
    },
    panel2,
    panel3,
    panel4,
  ];
}

/** Build DAG node descriptors sorted by depth then production-first ordering. */
export function buildDossierNodes(
  queue: QueueItem[],
  statusByFile: Map<string, string>,
  receipts: Receipt[],
): DossierNode[] {
  const byFile = new Map<string, Receipt[]>();
  for (const receipt of receipts) {
    const list = byFile.get(receipt.file) ?? [];
    list.push(receipt);
    byFile.set(receipt.file, list);
  }
  return queue.map((item) => {
    const fileReceipts = byFile.get(item.file) ?? [];
    const accepted = fileReceipts.find((r) => r.verdict === "ACCEPT_TYPE_ONLY" && statusByFile.get(item.file) === "DONE");
    const last = accepted ?? fileReceipts.at(-1);
    const status = statusByFile.get(item.file) ?? "PENDING";
    return {
      file: item.file,
      shortName: item.file.split("/").pop() ?? item.file,
      depth: item.depth,
      isTestFile: item.isTestFile,
      status,
      errorsBefore: item.stageErrors,
      errorsAfter: accepted !== undefined ? accepted.tsc.fileAfter : last !== undefined ? last.tsc.fileAfter : null,
      imports: item.imports,
      receiptId: last?.receiptId ?? null,
      emitIdentical: last?.emitIdentical ?? null,
      emitBefore: last !== undefined ? last.emitHashBefore.slice(0, 12) : null,
      emitAfter: last !== undefined ? last.emitHashAfter.slice(0, 12) : null,
      sonarGate: last?.sonar.gate ?? null,
      analysisKey: last?.sonar.analysisKey ?? null,
      complexity: last !== undefined ? `${last.complexity.before} -> ${last.complexity.after}` : null,
      anyCount: last !== undefined ? `${last.anyCount.before} -> ${last.anyCount.after}` : null,
      reasons: last?.reasons ?? [],
      patch: last?.patch ?? null,
    };
  });
}

function renderGaugeSvg(initial: number, closed: number): string {
  const pct = initial > 0 ? Math.min(100, Math.round((closed / initial) * 100)) : 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);
  return `<svg class="gauge-svg" viewBox="0 0 132 132" width="132" height="132" aria-label="${pct}% errors closed">
    <circle cx="66" cy="66" r="${radius}" fill="none" stroke="var(--line)" stroke-width="11"/>
    <circle cx="66" cy="66" r="${radius}" fill="none" stroke="url(#ratchetGrad)" stroke-width="11" stroke-linecap="round"
      stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 66 66)"/>
    <defs><linearGradient id="ratchetGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="var(--done)"/><stop offset="100%" stop-color="var(--accent)"/>
    </linearGradient></defs>
    <text x="66" y="64" text-anchor="middle" class="gauge-pct">${pct}%</text>
    <text x="66" y="82" text-anchor="middle" class="gauge-sub">CLOSED</text>
  </svg>`;
}

function renderOutcomeBar(view: DossierFactsView): string {
  const total = Math.max(1, view.queued);
  const seg = (count: number, cls: string, label: string): string =>
    count <= 0 ? "" : `<span class="seg ${cls}" style="width:${((count / total) * 100).toFixed(2)}%" title="${label}: ${count}"></span>`;
  return `<div class="outcome-bar" aria-label="Outcome breakdown">${
    seg(view.accepted, "seg-done", "Accepted") +
    seg(view.flagged, "seg-flag", "Flagged") +
    seg(view.needsHuman, "seg-human", "Needs Human") +
    seg(view.heldSonar, "seg-hold", "Held Sonar") +
    seg(view.pending, "seg-pend", "Pending")
  }</div>`;
}

function comicSvg(panel: ComicPanel, idx: number): string {
  const icons = [
    '<circle cx="18" cy="18" r="10" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M18 12v6l4 2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    '<path d="M18 5L7 10v7.5c0 6.8 4.6 11.4 11 13.5 6.4-2.1 11-6.7 11-13.5V10L18 5z" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M13.5 18l3 3 6.5-6.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    '<polygon points="18,6 29,12 29,24 18,30 7,24 7,12" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="18" cy="18" r="4" fill="none" stroke="currentColor" stroke-width="1.9"/>',
    '<path d="M8 17h15v5a5 5 0 0 1-5 5h-5a5 5 0 0 1-5-5v-5z" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M23 18h2.5a2.5 2.5 0 0 1 0 5H23M12 10c0 1.5 1.5 2 1.5 3.5M17 9c0 1.5 1.5 2 1.5 3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ];
  return `<div class="comic-panel tone-${escapeHtml(panel.tone)}">
    <div class="comic-top">
      <span class="comic-badge">${escapeHtml(panel.badge)}</span>
      <svg class="comic-ico" viewBox="0 0 36 36" width="28" height="28" aria-hidden="true">${icons[idx] ?? icons[0]}</svg>
    </div>
    <div class="comic-title">${escapeHtml(panel.title)}</div>
    <div class="comic-stat">${escapeHtml(panel.stat)}</div>
    <p class="comic-cap">${escapeHtml(panel.caption)}</p>
  </div>`;
}

function renderHeartbeatTimeline(view: DossierFactsView): string {
  const startMs = Date.parse(view.startedAt);
  const endMs = Math.max(startMs + 1, Date.parse(view.endedAt ?? view.startedAt), ...view.heartbeats.map((b) => b.ms));
  const span = Math.max(1, endMs - startMs);
  const xFor = (ms: number): number => Math.max(12, Math.min(828, 12 + ((ms - startMs) / span) * 816));
  const beatTicks = view.heartbeats
    .slice(0, 400)
    .map((b) => {
      const x = xFor(b.ms).toFixed(1);
      return `<line x1="${x}" y1="18" x2="${x}" y2="38" stroke="var(--done)" stroke-width="2" opacity="0.82"/>`;
    })
    .join("");
  const resumePins = view.resumeTimesMs
    .map((ms) => {
      const x = xFor(ms).toFixed(1);
      return `<g><line x1="${x}" y1="6" x2="${x}" y2="48" stroke="var(--hold)" stroke-width="2.4"/><circle cx="${x}" cy="8" r="4" fill="var(--hold)"/></g>`;
    })
    .join("");
  const gapBands = view.heartbeatGaps
    .filter((g) => !g.coveredByResume)
    .map((g) => {
      const x1 = xFor(g.fromMs);
      const x2 = xFor(g.toMs);
      return `<rect x="${x1.toFixed(1)}" y="14" width="${Math.max(4, x2 - x1).toFixed(1)}" height="28" rx="4" fill="var(--human)" opacity="0.28"/>`;
    })
    .join("");
  return `<div class="hb-card">
    <div class="hb-head">
      <span>Shift Continuity (${view.heartbeats.length} heartbeats · ${view.resumes} crash resumes · ${view.heartbeatGaps.filter((g) => !g.coveredByResume).length} uncovered gaps)</span>
      <span class="hb-legend"><i class="dot-ok"></i>beat <i class="dot-hold"></i>resume <i class="dot-bad"></i>gap</span>
    </div>
    <svg class="hb-svg" viewBox="0 0 840 54" preserveAspectRatio="none">
      <line x1="12" y1="28" x2="828" y2="28" stroke="var(--line)" stroke-width="2"/>
      ${gapBands}${beatTicks}${resumePins}
    </svg>
    <div class="hb-times"><span>${escapeHtml(view.startedAt)}</span><span>${escapeHtml(view.endedAt ?? "in progress")}</span></div>
  </div>`;
}

function renderCheatAndMemory(view: DossierFactsView, memory: MemorySummary, traces: TraceSummary): string {
  const cheatCard =
    view.cheats.length === 0
      ? '<div class="empty-seal"><span>ZERO SHORTCUTS ATTEMPTED</span><small>No any-casts, suppressions, or weakened assertions detected across any diff.</small></div>'
      : `<div class="cheat-list">${view.cheats
          .map(
            (c, i) => `<div class="cheat-card">
              <div class="cheat-top"><span class="pill pill-bad">${escapeHtml(c.pattern)}</span><span class="muted">Case #${String(i + 1).padStart(2, "0")} · attempt ${c.attempt}</span></div>
              <div class="cheat-loc"><code>${escapeHtml(c.file)}:${c.line}</code></div>
              <p class="cheat-verdict">${escapeHtml(c.comment)}</p>
              ${c.text === "" ? "" : `<pre class="cheat-code">${escapeHtml(c.text)}</pre>`}
            </div>`,
          )
          .join("")}</div>`;

  const totalMem = Math.max(1, memory.total);
  const semPct = memory.total > 0 ? Math.round((memory.semantic / totalMem) * 100) : 0;
  const spanPills = Object.entries(traces.kinds)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([kind, count]) => `<span class="mini-pill">${escapeHtml(kind)}: <b>${count}</b></span>`)
    .join("");
  const memEntries =
    memory.entries.length === 0
      ? '<p class="muted">No Omega Memory entries recorded in this run.</p>'
      : `<ul class="mem-list">${memory.entries
          .slice(0, 8)
          .map(
            (e) =>
              `<li><span class="mem-tag mem-${escapeHtml(e.kind)}">${escapeHtml(e.kind)}</span> <span>${escapeHtml(truncate(e.content, 175))}</span></li>`,
          )
          .join("")}</ul>`;

  return `<section id="court" class="bento-2">
    <div class="panel">
      <div class="panel-head"><h2>Night Court Cheat Log</h2><span class="pill ${view.cheats.length > 0 ? "pill-bad" : "pill-ok"}">${view.cheats.length} blocked</span></div>
      ${cheatCard}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Omega Memory &amp; SDK Telemetry</h2><span class="pill pill-accent">${memory.total} records · ${traces.spanCount} spans</span></div>
      <div class="mem-bar-wrap">
        <div class="mem-bar"><span class="mem-sem" style="width:${semPct}%"></span><span class="mem-epi" style="width:${100 - semPct}%"></span></div>
        <div class="mem-counts"><span>Semantic signatures: <b>${memory.semantic}</b></span><span>Episodic lessons: <b>${memory.episodic}</b></span><span>Errors: <b>${traces.errorCount}</b></span></div>
      </div>
      ${spanPills === "" ? "" : `<div class="span-pills">${spanPills}</div>`}
      ${memEntries}
    </div>
  </section>`;
}

function renderAuditAndLedger(view: DossierFactsView): string {
  const statusClassMap: Record<string, string> = {
    DONE: "done",
    FLAGGED: "flagged",
    NEEDS_HUMAN: "human",
    HELD_SONAR: "held",
    PENDING: "pending",
  };
  const nodeByFile = new Map<string, string>();
  for (const p of view.acceptedProofs) nodeByFile.set(p.file, p.receiptId);

  const incidentsHtml =
    view.incidents.length === 0
      ? '<p class="muted">Nothing broke: no crashes, no timeouts, no rejected typist runs.</p>'
      : `<ul class="inc-list">${view.incidents.slice(0, 40).map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;

  const needsHtml =
    view.needsYou.length === 0
      ? '<p class="muted">Nothing needs you.</p>'
      : `<ul class="needs-list">${view.needsYou.slice(0, 30).map((n) => `<li><span class="mini-pill">${escapeHtml(n.kind)}</span> ${escapeHtml(n.text)}</li>`).join("")}</ul>`;

  const proofsHtml =
    view.acceptedProofs.length === 0
      ? '<p class="muted">No change was accepted.</p>'
      : `<div class="table-wrap"><table class="ledger-tbl"><thead><tr><th>File</th><th>Errors</th><th>Emit</th><th>Receipt</th><th>Gate</th></tr></thead><tbody>${view.acceptedProofs
          .map(
            (p) => `<tr class="row-jump" data-file="${escapeHtml(p.file)}">
              <td><code>${escapeHtml(p.file)}</code></td>
              <td>${p.before} → ${p.after}</td>
              <td><span class="pill pill-ok">${p.emitIdentical ? "identical" : "differs"}</span></td>
              <td><code>${escapeHtml(p.receiptId)}</code></td>
              <td>${escapeHtml(p.gate)}</td>
            </tr>`,
          )
          .join("")}</tbody></table></div>`;

  const boardChips = view.byFile
    .slice(0, 300)
    .map(
      (entry) =>
        `<button type="button" class="chip ${statusClassMap[entry.status] ?? "pending"} row-jump" data-file="${escapeHtml(entry.file)}" title="${escapeHtml(entry.file)}">${escapeHtml(entry.file.split("/").pop() ?? entry.file)} <b>${escapeHtml(entry.status)}</b></button>`,
    )
    .join("");

  return `<section id="timeline" class="stack">
    ${renderHeartbeatTimeline(view)}
    <div class="bento-2">
      <div class="panel">
        <div class="panel-head"><h2>What Went Wrong</h2><span class="pill">${view.incidents.length} events</span></div>
        ${incidentsHtml}
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Needs You</h2><span class="pill ${view.needsYou.length > 0 ? "pill-warn" : "pill-ok"}">${view.needsYou.length} actions</span></div>
        ${needsHtml}
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Accepted Proofs</h2><span class="pill pill-ok">${view.acceptedProofs.length} verified</span></div>
      ${proofsHtml}
    </div>
    <div class="panel">
      <div class="panel-head"><h2>File Board</h2><span class="pill">${view.byFile.length} files</span></div>
      <div class="board">${boardChips === "" ? '<span class="muted">No queued files.</span>' : boardChips}</div>
    </div>
  </section>`;
}

export function renderInteractiveDossierSections(
  view: DossierFactsView,
  nodes: DossierNode[],
  memory: MemorySummary,
  traces: TraceSummary,
): { styles: string; body: string; script: string } {
  const voiceScript = buildVoiceScript(view, memory);
  const panels = buildComicPanels(view, memory);
  const depths = [...new Set(nodes.map((n) => n.depth))].sort((a, b) => a - b);
  const statusClassMap: Record<string, string> = {
    DONE: "done",
    FLAGGED: "flagged",
    NEEDS_HUMAN: "human",
    HELD_SONAR: "held",
    PENDING: "pending",
  };
  const columnsHtml = depths
    .map((depth) => {
      const colNodes = nodes.filter((n) => n.depth === depth);
      const cards = colNodes
        .map(
          (node) => `<button type="button" class="dag-node ${statusClassMap[node.status] ?? "pending"}" data-file="${escapeHtml(node.file)}">
            <div class="dag-node-top"><span class="dag-kind">${node.isTestFile ? "TEST" : "PROD"}</span><span class="dag-delta">${node.errorsBefore}${node.errorsAfter !== null ? `→${node.errorsAfter}` : ""}</span></div>
            <span class="dag-name">${escapeHtml(node.shortName)}</span>
            <span class="dag-meta">${escapeHtml(node.status)}${node.emitIdentical === true ? " · emit===" : node.emitIdentical === false ? " · runtimeΔ" : ""}</span>
          </button>`,
        )
        .join("");
      return `<div class="dag-col"><div class="dag-col-head">Depth ${depth}${depth === 0 ? " (Leaves)" : ""}</div>${cards}</div>`;
    })
    .join("");

  const jsonPayload = JSON.stringify(nodes).split("<").join("\\u003c");
  const modeBadge = view.real ? "REAL RUN" : "FIXTURE / DEMO MODE";
  const modeLine = view.real
    ? "Every accepted change was edited by Tirion, proved by Court P1–P6, and gated by SonarQube."
    : "FIXTURE / DEMO MODE — deterministic stand-in editor on bundled fixture files; SonarQube gate NOT RUN.";

  const styles = dossierStyles();
  const body = `
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true"><circle cx="14" cy="14" r="10" fill="none" stroke="var(--accent)" stroke-width="2.2"/><path d="M14 8v6l4 2" fill="none" stroke="var(--done)" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="14" r="2.2" fill="var(--ink)"/></svg>
      <span class="brand-name">RATCHET</span>
      <span class="brand-target">${escapeHtml(view.targetLabel)}</span>
      <span class="mode-badge ${view.real ? "mode-real" : "mode-fix"}">${modeBadge}</span>
    </div>
    <nav class="nav-links">
      <a href="#overview">Overview</a>
      <a href="#dag">DAG &amp; Proofs</a>
      <a href="#chronicle">Chronicle</a>
      <a href="#court">Court &amp; Memory</a>
      <a href="#timeline">Timeline</a>
      <button type="button" class="btn btn-sm" id="theme-toggle">Dawn Theme</button>
    </nav>
  </div>
</header>
<main class="shell">
  <section id="overview" class="hero-grid">
    <div class="panel hero-main">
      <div class="hero-title-row">
        <div>
          <span class="eyebrow">MORNING HANDOVER DOSSIER · ${escapeHtml(view.stage.toUpperCase())}</span>
          <h1>Morning Report — ${escapeHtml(view.targetLabel)}</h1>
          <p class="sub">${escapeHtml(modeLine)}</p>
        </div>
        ${renderGaugeSvg(view.initialStageErrors, view.closedErrors)}
      </div>
      ${renderOutcomeBar(view)}
      <div class="voice-card">
        <div class="voice-controls">
          <button type="button" class="btn btn-primary" id="play-briefing">Play Voice Briefing</button>
          <button type="button" class="btn" id="stop-briefing">Stop</button>
          <button type="button" class="btn" id="copy-briefing">Copy Summary</button>
          <div class="eq" id="voice-eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
          <span id="voice-status" class="muted">Offline browser speech (from computed facts)</span>
        </div>
        <p id="voice-script" class="voice-text">${escapeHtml(voiceScript)}</p>
      </div>
    </div>
    <div class="hero-side">
      <div class="hero-kpis">
        <div class="kpi kpi-ok"><span class="kpi-lbl">Accepted</span><span class="kpi-val">${view.accepted} / ${view.queued}</span><small>Emit-identical proofs</small></div>
        <div class="kpi"><span class="kpi-lbl">Stage Errors</span><span class="kpi-val">${view.initialStageErrors} → ${view.finalStageErrors}</span><small>${view.closedErrors} closed overnight</small></div>
        <div class="kpi kpi-warn"><span class="kpi-lbl">Cheats Blocked</span><span class="kpi-val">${view.cheatCount}</span><small>${view.flagged} runtime-flagged</small></div>
        <div class="kpi kpi-hold"><span class="kpi-lbl">Resumes / Wall</span><span class="kpi-val">${view.resumes} · ${escapeHtml(formatDuration(view.durationMs))}</span><small>${view.tirionCalls} Tirion calls · ${view.attempts} attempts</small></div>
      </div>
      <div class="panel gate-card">
        <div class="panel-head"><h2>Gate &amp; Crew</h2><span class="pill ${view.real && view.receivedSonarOk ? "pill-ok" : "pill-warn"}">${view.real ? (view.receivedSonarOk ? "SONAR OK" : "REVIEW GATE") : "SKIPPED_FIXTURE"}</span></div>
        <ul class="compact-list">
          <li>Shift: <code>${escapeHtml(view.startedAt)}</code> → <code>${escapeHtml(view.endedAt ?? "running")}</code></li>
          <li>Stop reason: <b>${escapeHtml(view.stopReason)}</b> · Receipts: <b>${view.receiptCount}</b></li>
          <li>Analyst: <code>${escapeHtml(view.analystModel)}</code> · Typist: <code>${escapeHtml(view.tirionBin)}</code></li>
          <li>Staging PR: ${view.prUrl !== null ? `<a class="pr-link" href="${escapeHtml(view.prUrl)}" target="_blank" rel="noreferrer">${escapeHtml(view.prUrl)} ↗</a>` : `<span class="muted">${view.real ? "none opened" : "not used in fixture mode"}</span>`}</li>
        </ul>
      </div>
    </div>
  </section>

  <section id="dag" class="panel">
    <div class="panel-head">
      <h2>Dependency-Depth Heat Map</h2>
      <div class="dag-tools">
        <input type="search" id="dag-search" class="search-in" placeholder="Filter files..." aria-label="Filter DAG files"/>
        <div class="filter-bar" id="dag-filters">
          <button type="button" class="fbtn active" data-filter="ALL">All (${nodes.length})</button>
          <button type="button" class="fbtn" data-filter="DONE">DONE (${view.accepted})</button>
          <button type="button" class="fbtn" data-filter="FLAGGED">FLAGGED (${view.flagged})</button>
          <button type="button" class="fbtn" data-filter="NEEDS_HUMAN">NEEDS_HUMAN (${view.needsHuman})</button>
          <button type="button" class="fbtn" data-filter="HELD_SONAR">HELD_SONAR (${view.heldSonar})</button>
        </div>
      </div>
    </div>
    <div class="dag-split">
      <div class="dag-stage" id="dag-stage">
        <svg class="dag-svg" id="dag-svg"></svg>
        <div class="dag-wrap" id="dag-board">${columnsHtml === "" ? '<span class="muted">No queued files.</span>' : columnsHtml}</div>
      </div>
      <aside class="inspector" id="receipt-inspector">Click a file node to inspect its Court receipt, emit hashes, imports, and Sonar gate.</aside>
    </div>
  </section>

  <section id="chronicle" class="panel">
    <div class="panel-head"><h2>Night Shift Chronicle</h2><span class="pill">4-Panel Recap</span></div>
    <div class="comic-grid">${panels.map((panel, i) => comicSvg(panel, i)).join("")}</div>
  </section>

  ${renderCheatAndMemory(view, memory, traces)}
  ${renderAuditAndLedger(view)}

  <footer class="foot">Generated deterministically by Ratchet from <code>runs/ledger.jsonl</code>, <code>runs/receipts/</code>, <code>omega-memory.json</code>, and <code>omega-traces.jsonl</code>. No numbers were model-generated.</footer>
</main>
<script id="ratchet-dossier-data" type="application/json">${jsonPayload}</script>`;

  const script = dossierClientScript();
  return { styles, body, script };
}

function dossierStyles(): string {
  return `
:root {
  --bg:#07090e; --bg-elev:#0d1118; --card:rgba(16,21,30,0.88); --card-solid:#10151e;
  --ink:#eef2f7; --muted:#94a3b8; --line:rgba(148,163,184,0.18);
  --done:#22c55e; --flag:#f59e0b; --human:#f43f5e; --hold:#a855f7; --pend:#64748b; --accent:#38bdf8;
}
[data-theme="dawn"] {
  --bg:#f6f4ef; --bg-elev:#ffffff; --card:rgba(255,255,255,0.92); --card-solid:#ffffff;
  --ink:#111827; --muted:#4b5563; --line:rgba(17,24,39,0.13);
  --done:#15803d; --flag:#b45309; --human:#be123c; --hold:#7e22ce; --pend:#6b7280; --accent:#0284c7;
}
* { box-sizing:border-box; }
html { scroll-behavior:smooth; }
body {
  margin:0; color:var(--ink);
  font:15px/1.55 "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  background-color:var(--bg);
  background-image:
    radial-gradient(1100px 420px at 14% -5%, rgba(56,189,248,0.13), transparent 60%),
    radial-gradient(900px 380px at 88% -8%, rgba(168,85,247,0.11), transparent 60%),
    radial-gradient(var(--line) 1px, transparent 1px);
  background-size:auto, auto, 26px 26px;
}
code, pre { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size:.86em; }
.topbar { position:sticky; top:0; z-index:40; backdrop-filter:blur(16px); background:color-mix(in srgb, var(--bg) 78%, transparent); border-bottom:1px solid var(--line); }
.topbar-inner { max-width:1280px; margin:0 auto; padding:.65rem 1.25rem; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.75rem; }
.brand { display:flex; align-items:center; gap:.55rem; flex-wrap:wrap; }
.brand-name { font-weight:800; letter-spacing:.08em; font-size:.88rem; }
.brand-target { color:var(--muted); font-size:.84rem; }
.mode-badge { font-size:.7rem; font-weight:700; letter-spacing:.05em; padding:.18rem .55rem; border-radius:999px; border:1px solid var(--line); }
.mode-real { color:var(--done); border-color:color-mix(in srgb, var(--done) 50%, transparent); background:color-mix(in srgb, var(--done) 12%, transparent); }
.mode-fix { color:var(--flag); border-color:color-mix(in srgb, var(--flag) 50%, transparent); background:color-mix(in srgb, var(--flag) 12%, transparent); }
.nav-links { display:flex; align-items:center; gap:.75rem; flex-wrap:wrap; }
.nav-links a { color:var(--muted); text-decoration:none; font-size:.82rem; font-weight:600; }
.nav-links a:hover { color:var(--ink); }
.shell { max-width:1280px; margin:0 auto; padding:1.35rem 1.25rem 3rem; display:flex; flex-direction:column; gap:1.15rem; }
.panel { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:1.15rem 1.25rem; box-shadow:inset 0 1px 0 rgba(255,255,255,0.05), 0 10px 30px rgba(0,0,0,0.16); }
.panel-head { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.6rem; margin-bottom:.75rem; }
.panel-head h2 { margin:0; font-size:1.05rem; letter-spacing:-.01em; }
.eyebrow { font-size:.72rem; font-weight:700; letter-spacing:.08em; color:var(--accent); }
h1 { margin:.2rem 0 .35rem; font-size:1.75rem; letter-spacing:-.03em; line-height:1.18; }
.sub { margin:0; color:var(--muted); font-size:.9rem; }
.hero-grid { display:grid; grid-template-columns:1.25fr 1fr; gap:1rem; }
.hero-main { display:flex; flex-direction:column; justify-content:space-between; gap:1rem; }
.hero-title-row { display:flex; justify-content:space-between; align-items:center; gap:1rem; }
.gauge-svg { flex-shrink:0; }
.gauge-pct { fill:var(--ink); font-size:22px; font-weight:800; }
.gauge-sub { fill:var(--muted); font-size:9px; font-weight:700; letter-spacing:.12em; }
.outcome-bar { display:flex; height:9px; border-radius:999px; overflow:hidden; background:var(--line); gap:2px; }
.seg { display:block; height:100%; }
.seg-done { background:var(--done); } .seg-flag { background:var(--flag); } .seg-human { background:var(--human); } .seg-hold { background:var(--hold); } .seg-pend { background:var(--pend); }
.voice-card { border:1px solid var(--line); border-radius:12px; padding:.85rem 1rem; background:color-mix(in srgb, var(--bg-elev) 70%, transparent); }
.voice-controls { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; }
.voice-text { margin:.55rem 0 0; font-size:.88rem; color:var(--ink); }
.eq { display:flex; align-items:flex-end; gap:3px; height:18px; padding:0 .25rem; }
.eq span { width:3px; height:4px; border-radius:2px; background:var(--accent); transition:height .15s; }
.eq.speaking span { animation:eqPulse .75s infinite ease-in-out alternate; }
.eq.speaking span:nth-child(2) { animation-delay:.15s; } .eq.speaking span:nth-child(3) { animation-delay:.3s; } .eq.speaking span:nth-child(4) { animation-delay:.2s; } .eq.speaking span:nth-child(5) { animation-delay:.4s; }
@keyframes eqPulse { from { height:4px; } to { height:17px; } }
.btn { cursor:pointer; background:color-mix(in srgb, var(--ink) 8%, transparent); color:var(--ink); border:1px solid var(--line); border-radius:9px; padding:.42rem .78rem; font-weight:600; font-size:.8rem; }
.btn:hover { border-color:var(--accent); }
.btn-primary { background:linear-gradient(135deg, var(--accent), var(--done)); color:#061018; border:none; }
.btn-sm { padding:.3rem .65rem; font-size:.76rem; }
.hero-side { display:flex; flex-direction:column; gap:.85rem; }
.hero-kpis { display:grid; grid-template-columns:1fr 1fr; gap:.75rem; }
.kpi { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:.8rem .95rem; display:flex; flex-direction:column; gap:.15rem; }
.kpi.kpi-ok { border-color:color-mix(in srgb, var(--done) 45%, var(--line)); }
.kpi.kpi-warn { border-color:color-mix(in srgb, var(--flag) 45%, var(--line)); }
.kpi.kpi-hold { border-color:color-mix(in srgb, var(--hold) 45%, var(--line)); }
.kpi-lbl { font-size:.7rem; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); }
.kpi-val { font-size:1.38rem; font-weight:800; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
.kpi small { color:var(--muted); font-size:.74rem; }
.compact-list { margin:0; padding-left:1.1rem; font-size:.84rem; }
.compact-list li { margin:.25rem 0; }
.pr-link { color:var(--accent); font-weight:600; text-decoration:none; }
.pr-link:hover { text-decoration:underline; }
.pill, .mini-pill { display:inline-flex; align-items:center; gap:.25rem; font-size:.72rem; font-weight:700; padding:.16rem .52rem; border-radius:999px; border:1px solid var(--line); color:var(--muted); }
.pill-ok { color:var(--done); border-color:color-mix(in srgb, var(--done) 45%, transparent); }
.pill-warn { color:var(--flag); border-color:color-mix(in srgb, var(--flag) 45%, transparent); }
.pill-bad { color:var(--human); border-color:color-mix(in srgb, var(--human) 45%, transparent); }
.pill-accent { color:var(--accent); border-color:color-mix(in srgb, var(--accent) 45%, transparent); }
.dag-tools { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
.search-in { background:var(--bg-elev); color:var(--ink); border:1px solid var(--line); border-radius:9px; padding:.32rem .65rem; font-size:.8rem; min-width:160px; }
.filter-bar { display:flex; flex-wrap:wrap; gap:.35rem; }
.fbtn { cursor:pointer; background:var(--bg-elev); color:var(--muted); border:1px solid var(--line); border-radius:999px; padding:.22rem .62rem; font-size:.74rem; font-weight:600; }
.fbtn.active { background:var(--ink); color:var(--bg); border-color:var(--ink); }
.dag-split { display:grid; grid-template-columns:1.35fr .95fr; gap:1rem; align-items:start; }
.dag-stage { position:relative; overflow-x:auto; padding:.5rem .35rem; border:1px solid var(--line); border-radius:12px; background:color-mix(in srgb, var(--bg-elev) 60%, transparent); min-height:220px; }
.dag-svg { position:absolute; top:0; left:0; pointer-events:none; overflow:visible; }
.dag-wrap { position:relative; display:flex; gap:1.65rem; min-width:max-content; z-index:1; }
.dag-col { min-width:170px; display:flex; flex-direction:column; gap:.5rem; }
.dag-col-head { font-size:.7rem; font-weight:700; color:var(--muted); text-transform:uppercase; letter-spacing:.06em; }
.dag-node { text-align:left; cursor:pointer; border:1.5px solid var(--line); background:var(--card-solid); color:var(--ink); border-radius:11px; padding:.5rem .65rem; display:flex; flex-direction:column; gap:.18rem; transition:transform .12s, opacity .15s, border-color .15s; }
.dag-node:hover { transform:translateY(-1px); border-color:var(--accent); }
.dag-node.selected { outline:2px solid var(--accent); box-shadow:0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.dag-node.dim { opacity:.25; }
.dag-node.done { border-left:4px solid var(--done); }
.dag-node.flagged { border-left:4px solid var(--flag); }
.dag-node.human { border-left:4px solid var(--human); }
.dag-node.held { border-left:4px solid var(--hold); }
.dag-node-top { display:flex; justify-content:space-between; font-size:.66rem; font-weight:700; color:var(--muted); }
.dag-name { font-weight:700; font-size:.82rem; word-break:break-word; }
.dag-meta { font-size:.71rem; color:var(--muted); }
.inspector { border:1px solid var(--line); border-radius:12px; padding:1rem; background:var(--card-solid); font-size:.85rem; position:sticky; top:66px; }
.insp-head { display:flex; justify-content:space-between; align-items:flex-start; gap:.5rem; margin-bottom:.6rem; }
.insp-grid { display:grid; grid-template-columns:1fr 1fr; gap:.45rem; margin:.65rem 0; }
.insp-box { border:1px solid var(--line); border-radius:9px; padding:.45rem .6rem; }
.insp-box small { display:block; color:var(--muted); font-size:.69rem; text-transform:uppercase; }
.dep-chip { cursor:pointer; background:color-mix(in srgb, var(--accent) 12%, transparent); color:var(--accent); border:1px solid color-mix(in srgb, var(--accent) 35%, transparent); border-radius:6px; padding:.1rem .4rem; font-size:.76rem; margin:.15rem .25rem .15rem 0; display:inline-block; }
.comic-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:.8rem; }
.comic-panel { background:var(--card-solid); border:1px solid var(--line); border-radius:13px; padding:.95rem; display:flex; flex-direction:column; gap:.35rem; }
.comic-panel.tone-ok { border-top:3px solid var(--done); }
.comic-panel.tone-warn { border-top:3px solid var(--flag); }
.comic-panel.tone-accent { border-top:3px solid var(--hold); }
.comic-panel.tone-neutral { border-top:3px solid var(--accent); }
.comic-top { display:flex; justify-content:space-between; align-items:center; color:var(--muted); }
.comic-badge { font-size:.68rem; font-weight:700; letter-spacing:.06em; }
.comic-title { font-weight:700; font-size:1rem; }
.comic-stat { font-size:1.45rem; font-weight:800; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
.comic-cap { margin:0; font-size:.82rem; color:var(--muted); }
.bento-2 { display:grid; grid-template-columns:1fr 1fr; gap:1rem; }
.stack { display:flex; flex-direction:column; gap:1rem; }
.cheat-list { display:flex; flex-direction:column; gap:.65rem; }
.cheat-card { border:1px solid color-mix(in srgb, var(--human) 35%, var(--line)); border-radius:11px; padding:.75rem .85rem; background:color-mix(in srgb, var(--human) 5%, var(--card-solid)); }
.cheat-top { display:flex; justify-content:space-between; align-items:center; margin-bottom:.25rem; }
.cheat-verdict { margin:.3rem 0; font-size:.84rem; }
.cheat-code { margin:.35rem 0 0; padding:.45rem .6rem; border-radius:8px; background:var(--bg); border:1px solid var(--line); overflow-x:auto; color:var(--human); }
.empty-seal { border:1px dashed color-mix(in srgb, var(--done) 45%, var(--line)); border-radius:12px; padding:1.1rem; text-align:center; display:flex; flex-direction:column; gap:.25rem; }
.empty-seal span { font-weight:800; font-size:.85rem; color:var(--done); letter-spacing:.06em; }
.mem-bar-wrap { margin-bottom:.65rem; }
.mem-bar { display:flex; height:8px; border-radius:999px; overflow:hidden; background:var(--line); }
.mem-sem { background:var(--accent); } .mem-epi { background:var(--hold); }
.mem-counts { display:flex; flex-wrap:wrap; gap:.9rem; font-size:.78rem; color:var(--muted); margin-top:.35rem; }
.span-pills { display:flex; flex-wrap:wrap; gap:.35rem; margin-bottom:.6rem; }
.mem-list, .inc-list, .needs-list { margin:0; padding-left:1.1rem; font-size:.83rem; }
.mem-list li, .inc-list li, .needs-list li { margin:.35rem 0; }
.mem-tag { font-size:.68rem; font-weight:700; text-transform:uppercase; padding:.1rem .4rem; border-radius:5px; border:1px solid var(--line); }
.mem-semantic { color:var(--accent); } .mem-episodic { color:var(--hold); }
.hb-card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:.85rem 1.1rem; }
.hb-head { display:flex; justify-content:space-between; flex-wrap:wrap; gap:.5rem; font-size:.82rem; font-weight:600; margin-bottom:.35rem; }
.hb-legend { color:var(--muted); font-weight:400; display:flex; align-items:center; gap:.45rem; }
.dot-ok, .dot-hold, .dot-bad { display:inline-block; width:8px; height:8px; border-radius:99px; }
.dot-ok { background:var(--done); } .dot-hold { background:var(--hold); } .dot-bad { background:var(--human); }
.hb-svg { width:100%; height:44px; display:block; }
.hb-times { display:flex; justify-content:space-between; font-size:.72rem; color:var(--muted); }
.table-wrap { overflow-x:auto; }
.ledger-tbl { width:100%; border-collapse:collapse; font-size:.83rem; }
.ledger-tbl th, .ledger-tbl td { text-align:left; padding:.48rem .55rem; border-bottom:1px solid var(--line); }
.ledger-tbl th { font-size:.72rem; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
.row-jump { cursor:pointer; }
.ledger-tbl tbody tr:hover { background:color-mix(in srgb, var(--accent) 8%, transparent); }
.board { display:flex; flex-wrap:wrap; gap:.4rem; }
.chip { cursor:pointer; border:1px solid var(--line); border-radius:8px; padding:.28rem .55rem; font-size:.76rem; background:var(--card-solid); color:var(--ink); }
.chip b { font-weight:700; margin-left:.22rem; font-size:.69rem; }
.chip.done b { color:var(--done); } .chip.flagged b { color:var(--flag); } .chip.human b { color:var(--human); } .chip.held b { color:var(--hold); } .chip.pending b { color:var(--pend); }
.muted { color:var(--muted); }
.foot { text-align:center; color:var(--muted); font-size:.78rem; padding-top:.5rem; }
@media (max-width:960px) { .hero-grid, .dag-split, .bento-2 { grid-template-columns:1fr; } .inspector { position:static; } }
`;
}

function dossierClientScript(): string {
  return `<script>
(function(){
  var themeBtn=document.getElementById("theme-toggle");
  if(themeBtn){
    themeBtn.onclick=function(){
      var root=document.documentElement;
      var next=root.getAttribute("data-theme")==="dawn"?"nocturne":"dawn";
      if(next==="dawn"){root.setAttribute("data-theme","dawn");themeBtn.textContent="Nocturne Theme";}
      else{root.removeAttribute("data-theme");themeBtn.textContent="Dawn Theme";}
    };
  }
  var playBtn=document.getElementById("play-briefing"),stopBtn=document.getElementById("stop-briefing"),copyBtn=document.getElementById("copy-briefing"),statusEl=document.getElementById("voice-status"),scriptEl=document.getElementById("voice-script"),eqEl=document.getElementById("voice-eq");
  if(playBtn&&stopBtn&&scriptEl){
    playBtn.onclick=function(){
      if(!("speechSynthesis" in window)){statusEl.textContent="SpeechSynthesis unavailable; read script below.";return;}
      window.speechSynthesis.cancel();
      var u=new SpeechSynthesisUtterance(scriptEl.textContent||"");
      u.rate=1.03;
      u.onstart=function(){statusEl.textContent="Speaking morning handover...";if(eqEl)eqEl.classList.add("speaking");};
      u.onend=function(){statusEl.textContent="Briefing complete.";if(eqEl)eqEl.classList.remove("speaking");};
      window.speechSynthesis.speak(u);
    };
    stopBtn.onclick=function(){
      if("speechSynthesis" in window){window.speechSynthesis.cancel();statusEl.textContent="Stopped.";}
      if(eqEl)eqEl.classList.remove("speaking");
    };
  }
  if(copyBtn&&scriptEl&&navigator.clipboard){
    copyBtn.onclick=function(){
      navigator.clipboard.writeText(scriptEl.textContent||"").then(function(){if(statusEl)statusEl.textContent="Copied summary to clipboard.";});
    };
  }
  var raw=document.getElementById("ratchet-dossier-data"),insp=document.getElementById("receipt-inspector"),stage=document.getElementById("dag-stage"),svg=document.getElementById("dag-svg"),searchIn=document.getElementById("dag-search");
  if(!raw||!insp)return;
  var nodes=JSON.parse(raw.textContent||"[]"),byFile={},btnByFile={},activeFilter="ALL",activeQuery="";
  nodes.forEach(function(n){byFile[n.file]=n;});
  document.querySelectorAll(".dag-node").forEach(function(b){btnByFile[b.getAttribute("data-file")]=b;});
  function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
  function applyFilters(){
    nodes.forEach(function(n){
      var b=btnByFile[n.file];
      if(!b)return;
      var okStatus=activeFilter==="ALL"||n.status===activeFilter;
      var okQuery=activeQuery===""||n.file.toLowerCase().indexOf(activeQuery)>=0;
      if(okStatus&&okQuery)b.classList.remove("dim");else b.classList.add("dim");
    });
  }
  function drawEdges(activeFile){
    if(!stage||!svg)return;
    var sr=stage.getBoundingClientRect();
    svg.setAttribute("width",String(stage.scrollWidth));
    svg.setAttribute("height",String(stage.scrollHeight));
    var out="";
    nodes.forEach(function(n){
      var fromBtn=btnByFile[n.file];
      if(!fromBtn||!n.imports)return;
      var fr=fromBtn.getBoundingClientRect();
      n.imports.forEach(function(dep){
        var toBtn=btnByFile[dep];
        if(!toBtn)return;
        var tr=toBtn.getBoundingClientRect();
        var x1=tr.right-sr.left+stage.scrollLeft,y1=tr.top-sr.top+tr.height/2;
        var x2=fr.left-sr.left+stage.scrollLeft,y2=fr.top-sr.top+fr.height/2;
        var mx=(x1+x2)/2,hi=(activeFile===n.file||activeFile===dep);
        out+='<path d="M'+x1+' '+y1+' C'+mx+' '+y1+' '+mx+' '+y2+' '+x2+' '+y2+'" fill="none" stroke="'+(hi?'var(--accent)':'var(--muted)')+'" stroke-width="'+(hi?'2.4':'1.1')+'" opacity="'+(hi?'0.95':'0.28')+'"/>';
      });
    });
    svg.innerHTML=out;
  }
  function selectFile(file){
    var n=byFile[file];
    if(!n)return;
    document.querySelectorAll(".dag-node").forEach(function(b){b.classList.remove("selected");});
    if(btnByFile[file])btnByFile[file].classList.add("selected");
    drawEdges(file);
    var emitOk=n.emitIdentical===true;
    var html='<div class="insp-head"><div><b>'+esc(n.file)+'</b><br><span class="muted">'+(n.isTestFile?"Test file":"Production source")+' · Depth '+n.depth+'</span></div><span class="pill '+(n.status==="DONE"?"pill-ok":n.status==="FLAGGED"?"pill-warn":"pill-bad")+'">'+esc(n.status)+'</span></div>';
    html+='<div class="insp-grid"><div class="insp-box"><small>Stage Errors</small><b>'+n.errorsBefore+(n.errorsAfter!==null?" → "+n.errorsAfter:"")+'</b></div>';
    html+='<div class="insp-box"><small>Sonar Gate</small><b>'+esc(n.sonarGate||"—")+'</b></div>';
    html+='<div class="insp-box"><small>Complexity</small><code>'+esc(n.complexity||"—")+'</code></div>';
    html+='<div class="insp-box"><small>Explicit any</small><code>'+esc(n.anyCount||"—")+'</code></div></div>';
    if(n.receiptId){
      html+='<div class="insp-box" style="margin-bottom:.5rem"><small>Cryptographic Proof Receipt · <code>'+esc(n.receiptId)+'</code></small><b>'+(emitOk?"BYTE-IDENTICAL JS EMIT":"EMIT DIFFERS (QUARANTINED)")+'</b><br><code>'+esc(n.emitBefore)+'</code> vs <code>'+esc(n.emitAfter)+'</code>'+(n.analysisKey?'<br><small>Sonar Analysis: <code>'+esc(n.analysisKey)+'</code></small>':'')+'</div>';
    }
    if(n.imports&&n.imports.length){
      html+='<div style="margin-bottom:.45rem"><small class="muted">Imports in scope:</small><br>'+n.imports.map(function(i){return '<button type="button" class="dep-chip" data-jump="'+esc(i)+'">'+esc(i)+'</button>';}).join("")+'</div>';
    }
    if(n.patch){html+='<div style="margin-bottom:.45rem"><small class="muted">Quarantined patch:</small> <code>'+esc(n.patch)+'</code></div>';}
    if(n.reasons&&n.reasons.length){html+='<div><small class="muted">Court / Sonar reasons:</small><ul>'+n.reasons.map(function(r){return '<li>'+esc(r)+'</li>';}).join("")+'</ul></div>';}
    insp.innerHTML=html;
    insp.querySelectorAll("[data-jump]").forEach(function(j){
      j.onclick=function(){selectFile(j.getAttribute("data-jump"));};
    });
  }
  document.querySelectorAll("#dag-filters .fbtn").forEach(function(fb){
    fb.onclick=function(){
      document.querySelectorAll("#dag-filters .fbtn").forEach(function(x){x.classList.remove("active");});
      fb.classList.add("active");
      activeFilter=fb.getAttribute("data-filter")||"ALL";
      applyFilters();
    };
  });
  if(searchIn){
    searchIn.oninput=function(){activeQuery=(searchIn.value||"").trim().toLowerCase();applyFilters();};
  }
  document.querySelectorAll(".dag-node").forEach(function(btn){
    btn.onclick=function(){selectFile(btn.getAttribute("data-file"));};
  });
  document.querySelectorAll(".row-jump").forEach(function(el){
    el.onclick=function(){
      var f=el.getAttribute("data-file");
      if(f){selectFile(f);var dag=document.getElementById("dag");if(dag)dag.scrollIntoView({behavior:"smooth"});}
    };
  });
  drawEdges(null);
  var first=nodes.find(function(n){return n.status==="DONE";})||nodes[0];
  if(first)selectFile(first.file);
  window.addEventListener("resize",function(){var s=document.querySelector(".dag-node.selected");drawEdges(s?s.getAttribute("data-file"):null);});
})();
</script>`;
}
