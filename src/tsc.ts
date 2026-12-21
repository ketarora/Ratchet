import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TscError, TscSummary } from "./types";

/** TypeScript error families introduced by `noImplicitAny` (TS7000-TS7099). */
export function isStageErrorCode(code: string): boolean {
  return /^TS7\d{3}$/.test(code);
}

const DIAGNOSTIC_RE = /^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.*)$/;
const GLOBAL_RE = /^error\s+(TS\d+):\s+(.*)$/;

export function parseTscOutput(output: string): TscError[] {
  const errors: TscError[] = [];
  for (const rawLine of output.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.replace(/\u001b\[[0-9;]*m/g, "").trim();
    if (line === "") continue;
    const match = DIAGNOSTIC_RE.exec(line);
    if (match !== null) {
      errors.push({
        file: (match[1] as string).replace(/\\/g, "/").replace(/^\.\//, ""),
        line: Number(match[2]),
        column: Number(match[3]),
        code: match[4] as string,
        message: match[5] as string,
      });
      continue;
    }
    const global = GLOBAL_RE.exec(line);
    if (global !== null) {
      errors.push({ file: "(global)", line: 0, column: 0, code: global[1] as string, message: global[2] as string });
    }
  }
  return errors;
}

export function summarizeTsc(errors: TscError[], exitCode = 0): TscSummary {
  const perFileStageErrors: Record<string, number> = {};
  let stageErrors = 0;
  for (const error of errors) {
    if (!isStageErrorCode(error.code)) continue;
    stageErrors += 1;
    perFileStageErrors[error.file] = (perFileStageErrors[error.file] ?? 0) + 1;
  }
  return { exitCode, totalErrors: errors.length, stageErrors, perFileStageErrors, errors };
}

/**
 * The tsc entry point to use for a target repo: the target's own TypeScript when it has
 * one, otherwise Ratchet's (used by the bundled fixture repo, which has no node_modules).
 */
export function resolveTscBin(targetDir: string): string {
  const local = join(targetDir, "node_modules", "typescript", "bin", "tsc");
  if (existsSync(local)) return local;
  const own = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url));
  if (existsSync(own)) return own;
  throw new Error(`No TypeScript compiler found in ${targetDir} or in Ratchet's own node_modules`);
}

export interface RunTscOptions {
  flag?: boolean;
  tsconfig?: string;
  timeoutMs?: number;
}

/** Run the target's `tsc --noEmit` (optionally with `--noImplicitAny`) and summarise it. */
export function runTargetTsc(targetDir: string, options: RunTscOptions = {}): TscSummary {
  const tscBin = resolveTscBin(targetDir);
  const args = [tscBin, "-p", options.tsconfig ?? "tsconfig.json", "--noEmit", "--pretty", "false"];
  if (options.flag === true) args.push("--noImplicitAny");
  const result = spawnSync(process.execPath, args, {
    cwd: targetDir,
    encoding: "utf8",
    timeout: options.timeoutMs ?? 180_000,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  return summarizeTsc(parseTscOutput(output), result.status ?? 1);
}
