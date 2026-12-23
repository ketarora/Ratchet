#!/usr/bin/env node
import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { runAudit } from "./audit";
import {
  flagBool,
  flagNumber,
  flagString,
  loadDotEnvFile,
  parseArgs,
  runOptionsFromEnv,
} from "./config";
import { git } from "./git";
import { readMeta } from "./ledger";
import { formatPreflight, runPreflight } from "./preflight";
import { writeReports } from "./reporter";

const HELP = `Ratchet — an overnight strictness ratchet for TypeScript

Usage:
  tsx src/cli.ts run           [--target DIR] [--run-dir runs] [--max-minutes 600]
                               [--max-tirion-calls 120] [--max-attempts 3] [--no-sonar-gate]
                               [--test-cmd "npm test --silent"] [--label NAME] [--stage noImplicitAny]
  tsx src/cli.ts demo-fixture  [--fresh] [--slow-ms N]   FIXTURE/DEMO run on fixtures/mini-ts
  tsx src/cli.ts audit         [--run-dir runs] [--target DIR]
  tsx src/cli.ts report        [--run-dir runs]
  tsx src/cli.ts preflight     [--target DIR] [--mode fixture|real]

Environment: see .env.example (loaded from ./.env when present).`;

function repoRoot(): string {
  return resolve(fileURLToPath(new URL("..", import.meta.url)));
}

function setupFixtureRepo(work: string, source: string, fresh: boolean): void {
  if (fresh && existsSync(work)) rmSync(work, { recursive: true, force: true });
  cpSync(source, work, { recursive: true });
  git(work, ["init", "-q", "-b", "main"]);
  git(work, ["config", "core.autocrlf", "false"]);
  git(work, ["config", "user.name", "Ratchet Fixture"]);
  git(work, ["config", "user.email", "fixture@ratchet.local"]);
  git(work, ["add", "-A"]);
  git(work, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", "fixture baseline: mini-ts before noImplicitAny"]);
}

async function commandDemoFixture(flags: Record<string, string | boolean>): Promise<void> {
  const root = repoRoot();
  const source = join(root, "fixtures", "mini-ts");
  const expectedDir = join(root, "fixtures", "mini-ts-expected");
  if (!existsSync(source) || !existsSync(expectedDir)) {
    throw new Error("fixtures/mini-ts or fixtures/mini-ts-expected is missing");
  }
  const demoRoot = join(root, ".ratchet-demo");
  const runDir = join(demoRoot, "run");
  const work = join(demoRoot, "target");
  const meta = readMeta(runDir);
  const resume = meta !== null && meta.completed !== true && !flagBool(flags, "fresh") && existsSync(work);
  const slowMs = flagNumber(flags, "slow-ms", 0);
  process.stdout.write("FIXTURE/DEMO MODE — mini-ts fixture repository, scripted typist, SonarQube gate SKIPPED_FIXTURE\n");
  if (!resume) {
    if (existsSync(demoRoot)) rmSync(demoRoot, { recursive: true, force: true });
    setupFixtureRepo(work, source, true);
    process.stdout.write(`FIXTURE/DEMO setup: ${work} (git main) and ${runDir}\n`);
  } else {
    process.stdout.write(`FIXTURE/DEMO resume: ${runDir} (unfinished run found; use --fresh to restart)\n`);
  }
  const { runNightShift } = await import("./runner");
  const options = runOptionsFromEnv({ flags, env: { ...process.env, RATCHET_TARGET: work }, mode: "fixture" });
  const summary = await runNightShift({
    ...options,
    targetDir: work,
    runDir,
    targetLabel: "mini-ts (fixture)",
    maxMinutes: flagNumber(flags, "max-minutes", 0),
    maxTirionCalls: flagNumber(flags, "max-tirion-calls", 0),
    maxAttempts: Math.max(1, flagNumber(flags, "max-attempts", 3)),
    heartbeatSeconds: Math.max(1, flagNumber(flags, "heartbeat", 5)),
    testCommand: "node test/run.ts",
    testTimeoutMs: 60_000,
    tirion: { bin: "fixture-scripted-editor", timeoutMs: 1, extraArgs: [] },
    sonar: { enabled: false, hostUrl: "https://sonarcloud.io", token: "", projectKey: "", timeoutMs: 1, pollMs: 1 },
    fixture: { expectedDir, slowMs },
    baseBranch: "main",
    stagingBranch: "night-shift/staging",
  });
  process.stdout.write(
    `FIXTURE/DEMO summary: queued=${summary.queued} accepted=${summary.accepted} flagged=${summary.flagged} needs_human=${summary.needsHuman} held_sonar=${summary.heldSonar} pending=${summary.pending} stop=${summary.stopReason}\n`,
  );
  if (summary.report !== undefined) {
    process.stdout.write(`FIXTURE/DEMO report: ${summary.report.mdPath}\nFIXTURE/DEMO dashboard: ${summary.report.htmlPath}\n`);
  }
}

async function main(): Promise<void> {
  loadDotEnvFile(process.cwd());
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (command === "run") {
    const { runNightShift } = await import("./runner");
    const options = runOptionsFromEnv({ flags, env: process.env, mode: "real" });
    if (flagNumber(flags, "max-minutes", 0) > 0) options.resumeLimits = true;
    if (!options.sonar.enabled) {
      process.stdout.write("WARNING: SonarQube gate is disabled (--no-sonar-gate or SONAR_TOKEN unset). Receipts will say so.\n");
    }
    const summary = await runNightShift(options);
    process.stdout.write(
      `SUMMARY queued=${summary.queued} accepted=${summary.accepted} flagged=${summary.flagged} needs_human=${summary.needsHuman} held_sonar=${summary.heldSonar} pending=${summary.pending} stop=${summary.stopReason} stage_errors=${summary.finalStageErrors}\n`,
    );
    return;
  }
  if (command === "demo-fixture") {
    await commandDemoFixture(flags);
    return;
  }
  if (command === "audit") {
    const runDir = flagString(flags, "run-dir") ?? (existsSync("runs/run-meta.json") ? "runs" : join(repoRoot(), "runs"));
    const target = flagString(flags, "target");
    const result = runAudit(runDir, target !== undefined ? { targetDir: target } : {});
    for (const note of result.notes) process.stdout.write(`note: ${note}\n`);
    for (const violation of result.violations) process.stdout.write(`VIOLATION ${violation}\n`);
    process.stdout.write(result.ok ? "AUDIT PASS (A1-A7)\n" : `AUDIT FAIL (${result.violations.length} violations)\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === "report") {
    const runDir = flagString(flags, "run-dir") ?? "runs";
    const webhookUrl = (process.env.DISCORD_WEBHOOK_URL ?? "").trim();
    const written = await writeReports(runDir, webhookUrl !== "" ? { webhookUrl } : {});
    process.stdout.write(`report: ${written.mdPath}\ndashboard: ${written.htmlPath}\nwebhook sent: ${String(written.webhookSent)}\n`);
    return;
  }
  if (command === "preflight") {
    const mode = flagString(flags, "mode") === "fixture" ? "fixture" : "real";
    const target =
      flagString(flags, "target") ??
      (mode === "fixture" ? join(repoRoot(), "fixtures", "mini-ts") : (process.env.RATCHET_TARGET ?? "").trim());
    if (target === "") throw new Error("No target repository: pass --target <dir> or set RATCHET_TARGET");
    const result = await runPreflight({
      env: process.env,
      targetDir: target,
      mode,
      testCommand: flagString(flags, "test-cmd") ?? (mode === "fixture" ? "node test/run.ts" : (process.env.RATCHET_TEST_CMD ?? "").trim() || "npm test --silent"),
      testTimeoutMs: flagNumber(flags, "timeout-ms", 900_000),
      tsconfig: (process.env.RATCHET_TSCONFIG ?? "").trim() || "tsconfig.json",
    });
    process.stdout.write(`${formatPreflight(result)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  process.stdout.write(`${HELP}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`ratchet: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
