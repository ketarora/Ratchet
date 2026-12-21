import { join } from "node:path";
import { appendLine, nowIso, readText } from "./util";

export const HEARTBEAT_FILE = "heartbeat.log";

export function heartbeatLine(item: string, ts = nowIso()): string {
  return `${ts} alive item=${item}`;
}

export function appendHeartbeat(runDir: string, item: string): void {
  appendLine(join(runDir, HEARTBEAT_FILE), heartbeatLine(item));
}

export interface Heartbeat {
  ts: string;
  ms: number;
  text: string;
}

export function parseHeartbeats(text: string): Heartbeat[] {
  const beats: Heartbeat[] = [];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const ts = line.split(/\s+/)[0] ?? "";
    const ms = Date.parse(ts);
    if (!Number.isNaN(ms)) beats.push({ ts, ms, text: line });
  }
  return beats.sort((a, b) => a.ms - b.ms);
}

export function readHeartbeats(runDir: string): Heartbeat[] {
  return parseHeartbeats(readText(join(runDir, HEARTBEAT_FILE)) ?? "");
}

export interface HeartbeatGap {
  fromMs: number;
  toMs: number;
  gapMs: number;
  coveredByResume: boolean;
}

/** Gaps longer than 3x the heartbeat interval; the ones around a recorded restart are excused. */
export function heartbeatGaps(
  beats: Heartbeat[],
  intervalSeconds: number,
  resumeTimesMs: number[],
): HeartbeatGap[] {
  const threshold = Math.max(3 * intervalSeconds * 1000, 1000);
  const gaps: HeartbeatGap[] = [];
  for (let i = 1; i < beats.length; i += 1) {
    const previous = beats[i - 1] as Heartbeat;
    const current = beats[i] as Heartbeat;
    const gapMs = current.ms - previous.ms;
    if (gapMs <= threshold) continue;
    const coveredByResume = resumeTimesMs.some((ts) => ts >= previous.ms - 60_000 && ts <= current.ms + 60_000);
    gaps.push({ fromMs: previous.ms, toMs: current.ms, gapMs, coveredByResume });
  }
  return gaps;
}
