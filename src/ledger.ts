import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FinalStatus, LedgerEvent, LedgerStage, RunMeta, RunState, StageName } from "./types";
import { appendLine, nowIso, readJson, sha256, writeJson } from "./util";

export const LEDGER_FILE = "ledger.jsonl";
export const META_FILE = "run-meta.json";
export const STATE_FILE = "state.json";

export function idemKey(itemId: string, stage: string, attempt: number, baseSha: string): string {
  return sha256([itemId, stage, String(attempt), baseSha].join("|"));
}

export function readEvents(runDir: string): LedgerEvent[] {
  let text: string;
  try {
    text = readFileSync(join(runDir, LEDGER_FILE), "utf8");
  } catch {
    return [];
  }
  const events: LedgerEvent[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    try {
      const parsed = JSON.parse(trimmed) as LedgerEvent;
      if (typeof parsed.stage === "string" && typeof parsed.itemId === "string") events.push(parsed);
    } catch {
      // A torn last line after kill -9 is expected; ignore it.
    }
  }
  return events;
}

export interface EventInput {
  runId: string;
  itemId: string;
  stage: LedgerStage;
  attempt?: number;
  status: LedgerEvent["status"];
  baseSha?: string;
  note?: string;
  data?: Record<string, unknown>;
}

export function appendEvent(runDir: string, input: EventInput): LedgerEvent {
  const attempt = input.attempt ?? 0;
  const event: LedgerEvent = {
    ts: nowIso(),
    runId: input.runId,
    itemId: input.itemId,
    stage: input.stage,
    attempt,
    status: input.status,
    ...(input.baseSha !== undefined
      ? { idemKey: idemKey(input.itemId, input.stage, attempt, input.baseSha) }
      : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    ...(input.data !== undefined ? { data: input.data } : {}),
  };
  appendLine(join(runDir, LEDGER_FILE), JSON.stringify(event));
  return event;
}

/** True when a stage of this attempt already finished at this base commit. */
export function hasDone(events: LedgerEvent[], key: string): boolean {
  return events.some((event) => event.status === "done" && event.idemKey === key);
}

export function itemEvents(events: LedgerEvent[], itemId: string): LedgerEvent[] {
  return events.filter((event) => event.itemId === itemId);
}

const FINAL_STATUSES: Record<string, FinalStatus> = {
  done: "DONE",
  flagged: "FLAGGED",
  needs_human: "NEEDS_HUMAN",
  held_sonar: "HELD_SONAR",
};

/** The final status of an item, taken from the latest item-level event, if any. */
export function finalStatus(events: LedgerEvent[], itemId: string): FinalStatus | null {
  let status: FinalStatus | null = null;
  for (const event of itemEvents(events, itemId)) {
    if (event.stage !== "item") continue;
    const mapped = FINAL_STATUSES[event.status];
    if (mapped !== undefined) status = mapped;
  }
  return status;
}

export interface AttemptPosition {
  /** Attempt to resume, or the next attempt to start. */
  attempt: number;
  /** True when that attempt has events but never finished (crash in the middle). */
  inFlight: boolean;
}

/**
 * Work out where an unfinished item stands:
 * - an attempt with events whose failure was never recorded is resumed;
 * - otherwise the next attempt after the last failed one is started.
 */
export function attemptPosition(events: LedgerEvent[], itemId: string): AttemptPosition {
  const mine = itemEvents(events, itemId);
  let lastFailed = 0;
  let maxAny = 0;
  for (const event of mine) {
    if (event.stage === "run" || event.stage === "item") continue;
    if (event.attempt > maxAny) maxAny = event.attempt;
    if (event.stage === "attempt" && event.status === "failed" && event.attempt > lastFailed) {
      lastFailed = event.attempt;
    }
  }
  if (maxAny > lastFailed) return { attempt: maxAny, inFlight: true };
  return { attempt: lastFailed + 1, inFlight: false };
}

export function countResumes(events: LedgerEvent[], itemId?: string): number {
  return events.filter(
    (event) => event.stage === "attempt" && event.status === "resumed" && (itemId === undefined || event.itemId === itemId),
  ).length;
}

export function readMeta(runDir: string): RunMeta | null {
  return readJson<RunMeta>(join(runDir, META_FILE));
}

export function writeMeta(runDir: string, meta: RunMeta): void {
  writeJson(join(runDir, META_FILE), meta);
}

export function readState(runDir: string): RunState | null {
  return readJson<RunState>(join(runDir, STATE_FILE));
}

export function writeState(runDir: string, state: RunState): void {
  writeJson(join(runDir, STATE_FILE), state);
}

export function newRunId(stage: StageName): string {
  const stamp = nowIso().replace(/[-:.TZ]/g, "").slice(0, 14);
  return `${stage}-${stamp}`;
}
