import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { git } from "../../src/git";
import type { RunOptions } from "../../src/runner";

/** Create a fresh git repo from a fixture source directory; returns the baseline commit. */
export function setupFixtureRepo(work: string, source: string, branch = "main"): string {
  mkdirSync(work, { recursive: true });
  cpSync(source, work, { recursive: true });
  git(work, ["init", "-q", "-b", branch]);
  git(work, ["config", "core.autocrlf", "false"]);
  git(work, ["config", "user.name", "Ratchet Fixture"]);
  git(work, ["config", "user.email", "fixture@ratchet.local"]);
  git(work, ["add", "-A"]);
  git(work, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", "fixture baseline: mini-ts before noImplicitAny"]);
  return git(work, ["rev-parse", "HEAD"]).stdout.trim();
}

export function fixtureOptions(
  targetDir: string,
  runDir: string,
  expectedDir: string,
  overrides: Partial<RunOptions> = {},
): RunOptions {
  return {
    targetDir,
    runDir,
    mode: "fixture",
    stage: "noImplicitAny",
    targetLabel: "mini-ts (fixture)",
    maxMinutes: 0,
    maxTirionCalls: 0,
    maxAttempts: 3,
    heartbeatSeconds: 10,
    testCommand: "node test/run.ts",
    testTimeoutMs: 60_000,
    tirion: { bin: "fixture-scripted-editor", timeoutMs: 1, extraArgs: [] },
    sonar: { enabled: false, hostUrl: "https://sonarcloud.io", token: "", projectKey: "", timeoutMs: 1, pollMs: 1 },
    githubToken: "",
    fixture: { expectedDir, slowMs: 0 },
    baseBranch: "main",
    stagingBranch: "night-shift/staging",
    log: () => {},
    ...overrides,
  };
}

export function fixtureRoots(root: string): { source: string; expected: string } {
  return { source: join(root, "fixtures", "mini-ts"), expected: join(root, "fixtures", "mini-ts-expected") };
}
