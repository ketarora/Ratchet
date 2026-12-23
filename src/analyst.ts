import { liveOrScripted, type ScriptedTurnFunction } from "@future-agi/omega-core/testing";
import type { AnalystResult, QueueItem } from "./types";
import { extractJsonObject } from "./util";

export const ANALYST_INSTRUCTIONS = [
  "You are the Analyst of Ratchet's night shift.",
  "You read one file's TypeScript noImplicitAny errors and decide how a typist should remove them without changing runtime behaviour.",
  "Return ONLY one JSON object, with no prose or markdown fences, shaped as:",
  '{"plan":"string with concrete steps and line numbers","risk":"LOW|MEDIUM|HIGH","verdict":"PROCEED|NEEDS_HUMAN","reasons":["..."]}',
  "Reply NEEDS_HUMAN (and never PROCEED) when the file uses eval, new Function, Proxy, Reflect, with, __proto__, or Object.defineProperty tricks, or when the fix cannot be done with type-only edits.",
  "You never edit files.",
].join(" ");

const MAX_ERROR_LINES = 40;
const MAX_SOURCE_LINES = 80;
const MAX_SOURCE_LINE_LENGTH = 200;

export interface AnalystPromptHints {
  memory?: string[];
  sonarIssues?: string[];
}

export function buildAnalystPrompt(
  item: QueueItem,
  attempt: number,
  retryReasons: string[],
  source = "",
  hints: AnalystPromptHints = {},
): string {
  const lines = [
    `ITEM: ${item.file}`,
    `ATTEMPT: ${attempt}`,
    `STAGE: noImplicitAny`,
    `TEST FILE: ${item.isTestFile ? "yes" : "no"}`,
    `RISK SIGNALS: ${item.riskSignals.length > 0 ? item.riskSignals.join(", ") : "none"}`,
    `TYPESCRIPT ERRORS (${item.stageErrors}):`,
    ...item.errorLines.slice(0, MAX_ERROR_LINES).map((line) => `- ${line}`),
  ];
  if (item.stageErrors > MAX_ERROR_LINES) lines.push(`- ... ${item.stageErrors - MAX_ERROR_LINES} more`);
  if ((hints.memory?.length ?? 0) > 0) {
    lines.push("OMEGA MEMORY (from earlier files in this run):");
    lines.push(...(hints.memory ?? []).map((entry) => `- ${entry}`));
  }
  if ((hints.sonarIssues?.length ?? 0) > 0) {
    lines.push("OPEN SONARQUBE ISSUES ON THIS FILE:");
    lines.push(...(hints.sonarIssues ?? []).map((issue) => `- ${issue}`));
  }
  if (retryReasons.length > 0) {
    lines.push("PREVIOUS ATTEMPT WAS REJECTED:");
    lines.push(...retryReasons.map((reason) => `- ${reason}`));
  }
  const sourceLines = source.replace(/\r\n/g, "\n").split("\n");
  if (source.trim() !== "") {
    const shownCount = Math.min(sourceLines.length, MAX_SOURCE_LINES);
    lines.push(`FILE CONTENT (first ${shownCount} of ${sourceLines.length} lines; line numbers on the left):`);
    for (let i = 0; i < shownCount; i += 1) {
      const raw = sourceLines[i] ?? "";
      const text = raw.length > MAX_SOURCE_LINE_LENGTH ? `${raw.slice(0, MAX_SOURCE_LINE_LENGTH)}…` : raw;
      lines.push(`${String(i + 1).padStart(4, " ")}| ${text}`);
    }
    if (sourceLines.length > MAX_SOURCE_LINES) {
      lines.push(`... ${sourceLines.length - MAX_SOURCE_LINES} more lines not shown`);
    }
  }
  lines.push("Decide: PROCEED with a concrete typing plan, or NEEDS_HUMAN with reasons.");
  return lines.join("\n");
}

/** Deterministic rules-based analyst: the default analyst when no live Omega model is configured. */
export function scriptedAnalyst(item: QueueItem, retryReasons: string[] = []): AnalystResult {
  if (item.riskSignals.length > 0) {
    return {
      plan: "Do not edit automatically.",
      risk: "HIGH",
      verdict: "NEEDS_HUMAN",
      reasons: [`risk signal: ${item.riskSignals.join(", ")}`],
      source: "scripted",
    };
  }
  const examples = item.errorLines.slice(0, 3).join("; ");
  const retryNote =
    retryReasons.length > 0 ? ` Last attempt was rejected: ${retryReasons.slice(0, 3).join("; ")}.` : "";
  return {
    plan:
      `Add explicit type annotations to remove the noImplicitAny errors (${examples}). ` +
      `Keep runtime behaviour identical, add no new branches, and use no any or suppression comments.${retryNote}`,
    risk: item.stageErrors > 12 ? "MEDIUM" : "LOW",
    verdict: "PROCEED",
    reasons: [],
    source: "scripted",
  };
}

const SIGNALS = [
  { name: "eval()", re: /\beval\s*\(/ },
  { name: "new Function()", re: /\bnew\s+Function\s*\(/ },
  { name: "Proxy", re: /\bnew\s+Proxy\s*\(/ },
  { name: "Reflect", re: /\bReflect\s*\./ },
  { name: "with statement", re: /\bwith\s*\(/ },
  { name: "__proto__", re: /__proto__/ },
  { name: "Object.defineProperty", re: /\bObject\.defineProperty\s*\(/ },
];

/** Rules-based analyst that works from the prompt text (used by the scripted Omega model turn). */
export function scriptedAnalystFromPrompt(prompt: string): AnalystResult {
  const riskLine = /RISK SIGNALS:\s*(.*)/.exec(prompt)?.[1]?.trim() ?? "none";
  const riskSignals = riskLine === "none" ? [] : riskLine.split(/,\s*/).filter((signal) => signal !== "");
  const errors = prompt
    .split("\n")
    .filter((line) => line.startsWith("- L"))
    .map((line) => line.slice(2));
  const item: QueueItem = {
    id: /ITEM:\s*(.*)/.exec(prompt)?.[1]?.trim() ?? "item",
    file: /ITEM:\s*(.*)/.exec(prompt)?.[1]?.trim() ?? "item",
    stageErrors: Number(/TYPESCRIPT ERRORS \((\d+)\)/.exec(prompt)?.[1] ?? String(errors.length)),
    depth: 0,
    imports: [],
    errorLines: errors,
    riskSignals,
    isTestFile: /TEST FILE:\s*yes/.test(prompt),
  };
  const rejected: string[] = [];
  const rejectedBlock = /PREVIOUS ATTEMPT WAS REJECTED:\n([\s\S]*?)(?:\nDecide:|$)/.exec(prompt);
  if (rejectedBlock !== null) {
    for (const line of (rejectedBlock[1] as string).split("\n")) {
      if (line.startsWith("- ")) rejected.push(line.slice(2));
    }
  }
  return scriptedAnalyst(item, rejected);
}

export function isLiveAnalystConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.OMEGA_LIVE_MODEL ?? "").trim() !== "" || env.OMEGA_LIVE_VERTEX === "1";
}

/** Parse the Analyst's JSON reply; fall back to the scripted decision if a live model misbehaves. */
export function parseAnalystReply(
  reply: string,
  fallback: AnalystResult,
  source: AnalystResult["source"],
): AnalystResult {
  const json = extractJsonObject(reply);
  if (json === null) return fallback;
  const plan = typeof json.plan === "string" ? json.plan.trim() : "";
  const risk = json.risk;
  const verdict = json.verdict;
  const reasons = Array.isArray(json.reasons)
    ? json.reasons.filter((item): item is string => typeof item === "string")
    : [];
  if (plan === "") return fallback;
  if (risk !== "LOW" && risk !== "MEDIUM" && risk !== "HIGH") return fallback;
  if (verdict !== "PROCEED" && verdict !== "NEEDS_HUMAN") return fallback;
  // Hard safety rule: a model may not PROCEED on a file with a known risk signal.
  if (verdict === "PROCEED" && fallback.risk === "HIGH") return fallback;
  return { plan, risk, verdict, reasons, source };
}

export function analystModelSpec(model: { id: string }): {
  id: string;
  name: string;
  instructions: string;
  model: string;
  tools: string[];
} {
  return {
    id: "ratchet-analyst",
    name: "Ratchet Analyst",
    instructions: ANALYST_INSTRUCTIONS,
    model: model.id,
    tools: [],
  };
}

/**
 * The Omega model for the Analyst: a live model when OMEGA_LIVE_MODEL is set,
 * otherwise the scripted model that answers with the rules-based plan.
 */
export function createAnalystModel(): { id: string } {
  const turn: ScriptedTurnFunction = (request) => {
    const lastUser = [...request.messages].reverse().find((message) => message.role === "user");
    const content = lastUser?.content ?? "";
    const prompt =
      typeof content === "string"
        ? content
        : content
            .map((part) => ("text" in part && typeof part.text === "string" ? part.text : ""))
            .join("");
    return { content: JSON.stringify(scriptedAnalystFromPrompt(prompt)) };
  };
  return liveOrScripted({
    scripted: {
      id: "scripted-analyst",
      turns: [turn],
    },
    maxCalls: 1,
  }) as unknown as { id: string };
}

export { SIGNALS as ANALYST_RISK_SIGNALS };
