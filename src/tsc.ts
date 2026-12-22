import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TscError, TscSummary } from "./types";

/** TypeScript error families introduced by `noImplicitAny` (TS7000-TS7099). */
export function isStageErrorCode(code: string): boolean {
  return /^TS7\d{3}$/.test(code);
}

interface DiagnosticParts {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

function skipSpaces(text: string, start: number): number {
  let i = start;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch !== " " && ch !== "\t") break;
    i++;
  }
  return i;
}

/** Parse `TS<digits>: <message>` starting at `start`; null when the shape is wrong. */
function parseCodeAndMessage(text: string, start: number): { code: string; message: string } | null {
  if (!text.startsWith("TS", start)) return null;
  let i = start + 2;
  const digitsStart = i;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch < "0" || ch > "9") break;
    i++;
  }
  if (i === digitsStart) return null;
  const code = text.slice(start, i);
  if (text.charAt(i) !== ":") return null;
  const colon = i;
  const messageStart = skipSpaces(text, colon + 1);
  if (messageStart === colon + 1) return null;
  return { code, message: text.slice(messageStart) };
}

/** Parse `file(line,col): error TSxxxx: message` without a backtracking regex. */
function parseDiagnosticLine(line: string): DiagnosticParts | null {
  let open = line.indexOf("(");
  while (open > 0) {
    const close = line.indexOf(")", open + 1);
    if (close < 0) return null;
    const coords = line.slice(open + 1, close).split(",");
    if (coords.length === 2 && /^\d+$/.test(coords[0] as string) && /^\d+$/.test(coords[1] as string)) {
      let i = close + 1;
      if (line.charAt(i) !== ":") return null;
      const afterColon = skipSpaces(line, i + 1);
      if (afterColon === i + 1) return null;
      if (!line.startsWith("error", afterColon)) return null;
      const afterError = skipSpaces(line, afterColon + 5);
      if (afterError === afterColon + 5) return null;
      const tail = parseCodeAndMessage(line, afterError);
      if (tail === null) return null;
      return {
        file: line.slice(0, open),
        line: Number(coords[0]),
        column: Number(coords[1]),
        code: tail.code,
        message: tail.message,
      };
    }
    open = line.indexOf("(", open + 1);
  }
  return null;
}

/** Parse `error TSxxxx: message` (no file position). */
function parseGlobalLine(line: string): { code: string; message: string } | null {
  if (!line.startsWith("error")) return null;
  const afterError = skipSpaces(line, 5);
  if (afterError === 5) return null;
  return parseCodeAndMessage(line, afterError);
}

export function parseTscOutput(output: string): TscError[] {
  const errors: TscError[] = [];
  for (const rawLine of output.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.replace(/\u001b\[[0-9;]*m/g, "").trim();
    if (line === "") continue;
    const diagnostic = parseDiagnosticLine(line);
    if (diagnostic !== null) {
      errors.push({
        file: diagnostic.file.replace(/\\/g, "/").replace(/^\.\//, ""),
        line: diagnostic.line,
        column: diagnostic.column,
        code: diagnostic.code,
        message: diagnostic.message,
      });
      continue;
    }
    const global = parseGlobalLine(line);
    if (global !== null) {
      errors.push({ file: "(global)", line: 0, column: 0, code: global.code, message: global.message });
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
