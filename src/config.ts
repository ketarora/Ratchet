import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RunOptions } from "./runner";
import type { RunMode, StageName } from "./types";

export interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

/** Tiny argv parser: `--flag`, `--flag value`, `--flag=value`. */
export function parseArgs(argv: string[]): ParsedArgs {
  const [command = "help", ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i] as string;
    if (!token.startsWith("--")) continue;
    const eq = token.indexOf("=");
    if (eq > 2) {
      flags[token.slice(2, eq)] = token.slice(eq + 1);
      continue;
    }
    const name = token.slice(2);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[name] = next;
      i += 1;
    } else {
      flags[name] = true;
    }
  }
  return { command, flags };
}

export function flagString(flags: Record<string, string | boolean>, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
}

export function flagNumber(flags: Record<string, string | boolean>, name: string, fallback: number): number {
  const raw = flagString(flags, name);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function flagBool(flags: Record<string, string | boolean>, name: string): boolean {
  return flags[name] === true || flags[name] === "true" || flags[name] === "1";
}

/** Load KEY=VALUE pairs from a .env file without overriding variables already in the environment. */
export function loadDotEnvFile(dir: string, env: NodeJS.ProcessEnv = process.env): void {
  const path = join(dir, ".env");
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (env[key] === undefined && value !== "") env[key] = value;
  }
}

function numberEnv(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = (env[key] ?? "").trim();
  if (raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function stringEnv(env: NodeJS.ProcessEnv, key: string, fallback = ""): string {
  const raw = (env[key] ?? "").trim();
  return raw === "" ? fallback : raw;
}

export interface RunOptionsSources {
  flags: Record<string, string | boolean>;
  env: NodeJS.ProcessEnv;
  mode: RunMode;
}

/** Build RunOptions from CLI flags and environment variables (flags win). */
export function runOptionsFromEnv(sources: RunOptionsSources): RunOptions {
  const { flags, env, mode } = sources;
  const targetDir = flagString(flags, "target") ?? stringEnv(env, "RATCHET_TARGET");
  if (targetDir === "") throw new Error("No target repository: pass --target <dir> or set RATCHET_TARGET");
  const fixtureMode = mode === "fixture";
  const sonarEnabled =
    !fixtureMode && !flagBool(flags, "no-sonar-gate") && stringEnv(env, "SONAR_TOKEN") !== "";
  const extraArgs = (stringEnv(env, "RATCHET_TIRION_ARGS").match(/"[^"]*"|\S+/g) ?? []).map((token) =>
    token.replace(/^"|"$/g, ""),
  );
  return {
    targetDir,
    runDir: flagString(flags, "run-dir") ?? (fixtureMode ? ".ratchet-demo/run" : "runs"),
    mode,
    stage: (flagString(flags, "stage") ?? stringEnv(env, "RATCHET_STAGE", "noImplicitAny")) as StageName,
    targetLabel: flagString(flags, "label") ?? targetDir.split(/[\\/]/).filter(Boolean).at(-1) ?? "target",
    tsconfig: stringEnv(env, "RATCHET_TSCONFIG", "tsconfig.json"),
    maxMinutes: flagNumber(flags, "max-minutes", numberEnv(env, "RATCHET_MAX_MINUTES", 600)),
    maxTirionCalls: flagNumber(flags, "max-tirion-calls", numberEnv(env, "RATCHET_MAX_TIRION_CALLS", 120)),
    maxAttempts: Math.max(1, flagNumber(flags, "max-attempts", numberEnv(env, "RATCHET_MAX_ATTEMPTS", 3))),
    heartbeatSeconds: Math.max(1, flagNumber(flags, "heartbeat", numberEnv(env, "RATCHET_HEARTBEAT_SECONDS", 60))),
    testCommand: flagString(flags, "test-cmd") ?? stringEnv(env, "RATCHET_TEST_CMD", fixtureMode ? "node test/run.ts" : "npm test --silent"),
    testTimeoutMs: numberEnv(env, "RATCHET_TEST_TIMEOUT_MS", 900_000),
    tirion: {
      bin: stringEnv(env, "TIRION_BIN", "tirion"),
      timeoutMs: numberEnv(env, "RATCHET_TIRION_TIMEOUT_MS", 720_000),
      extraArgs,
    },
    sonar: {
      enabled: sonarEnabled,
      hostUrl: stringEnv(env, "SONAR_HOST_URL", "https://sonarcloud.io"),
      token: stringEnv(env, "SONAR_TOKEN"),
      projectKey: stringEnv(env, "SONAR_TARGET_PROJECT_KEY"),
      timeoutMs: numberEnv(env, "RATCHET_SONAR_TIMEOUT_MS", 480_000),
      pollMs: numberEnv(env, "RATCHET_SONAR_POLL_MS", 10_000),
    },
    githubToken: stringEnv(env, "GITHUB_TOKEN"),
    ...(fixtureMode
      ? {
          fixture: {
            expectedDir: flagString(flags, "expected-dir") ?? "fixtures/mini-ts-expected",
            slowMs: flagNumber(flags, "slow-ms", 0),
          },
        }
      : {}),
    ...(stringEnv(env, "DISCORD_WEBHOOK_URL") !== "" ? { webhookUrl: stringEnv(env, "DISCORD_WEBHOOK_URL") } : {}),
    skipReport: flagBool(flags, "no-report"),
    baseBranch: flagString(flags, "base") ?? stringEnv(env, "RATCHET_BASE_BRANCH", "main"),
    stagingBranch: flagString(flags, "staging") ?? stringEnv(env, "RATCHET_STAGING_BRANCH", "night-shift/staging"),
  };
}
