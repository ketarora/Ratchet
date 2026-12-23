import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAudit } from "../src/audit";
import { formatPreflight, runPreflight } from "../src/preflight";
import { collectReportData, readReceipts, writeReports } from "../src/reporter";
import { runNightShift } from "../src/runner";
import { runTargetTsc } from "../src/tsc";
import { git, currentHead } from "../src/git";
import { attemptPosition, readEvents, readMeta, readState } from "../src/ledger";
import { readHeartbeats } from "../src/heartbeat";
import type { HttpJson } from "../src/sonar";
import { fixtureOptions, fixtureRoots, setupFixtureRepo } from "./helpers/fixture";

const ROOT = join(import.meta.dirname, "..");
const { source: SOURCE, expected: EXPECTED } = fixtureRoots(ROOT);
const TSX_CLI = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");

const tempDirs: string[] = [];
function tempDir(prefix = "ratchet-flow-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function freshFixture(): { work: string; runDir: string; expectedDir: string; base: string } {
  const root = tempDir();
  const work = join(root, "target");
  const runDir = join(root, "run");
  const base = setupFixtureRepo(work, SOURCE);
  return { work, runDir, expectedDir: EXPECTED, base };
}

function ledgerPath(runDir: string): string {
  return join(runDir, "ledger.jsonl");
}

function rewriteEvents(runDir: string, mutate: (events: Record<string, unknown>[]) => void): void {
  const events = readFileSync(ledgerPath(runDir), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  mutate(events);
  writeFileSync(ledgerPath(runDir), `${events.map((event) => JSON.stringify(event)).join("\n")}\n`);
}

function cloneRun(sourceRun: string): string {
  const copy = join(tempDir(), "run-copy");
  cpSync(sourceRun, copy, { recursive: true });
  return copy;
}

describe("fixture night shift end to end", () => {
  it("accepts type-only fixes, flags runtime edits, blocks cheats and needs a human for risk", async () => {
    const { work, runDir, expectedDir, base } = freshFixture();
    const summary = await runNightShift(fixtureOptions(work, runDir, expectedDir, { maxAttempts: 2 }));
    expect(summary.stopReason).toBe("queue_exhausted");
    expect(summary).toMatchObject({
      queued: 5,
      accepted: 2,
      flagged: 1,
      needsHuman: 2,
      heldSonar: 0,
      pending: 0,
      finalStageErrors: 3,
    });
    expect(summary.report?.webhookSent).toBe(false);

    // Staging holds exactly the two accepted commits; main never moved.
    expect(currentHead(work)).toBe(git(work, ["rev-parse", "night-shift/staging"]).stdout.trim());
    expect(git(work, ["rev-parse", "main"]).stdout.trim()).toBe(base);
    const log = git(work, ["log", "--format=%B", "main..night-shift/staging"]).stdout;
    expect(log).toContain("Ratchet-Item: src/money.ts");
    expect(log).toContain("Ratchet-Item: src/format.ts");
    expect(log).not.toContain("Ratchet-Item: src/cheat.ts");
    const norm = (value: string): string => value.replace(/\r\n/g, "\n");
    expect(norm(readFileSync(join(work, "src", "money.ts"), "utf8"))).toBe(norm(readFileSync(join(EXPECTED, "src", "money.ts"), "utf8")));
    expect(norm(readFileSync(join(work, "src", "runtime-shift.ts"), "utf8"))).toBe(norm(readFileSync(join(SOURCE, "src", "runtime-shift.ts"), "utf8")));
    expect(norm(readFileSync(join(work, "src", "cheat.ts"), "utf8"))).toBe(norm(readFileSync(join(SOURCE, "src", "cheat.ts"), "utf8")));

    // Receipts and artefacts exist for every attempt.
    const receipts = readReceipts(runDir);
    expect(receipts).toHaveLength(6);
    expect(receipts.filter((receipt) => receipt.verdict === "ACCEPT_TYPE_ONLY").map((receipt) => receipt.file).sort()).toEqual([
      "src/format.ts",
      "src/money.ts",
    ]);
    expect(receipts.find((receipt) => receipt.file === "src/runtime-shift.ts")?.verdict).toBe("ACCEPT_RUNTIME_FLAGGED");
    expect(receipts.filter((receipt) => receipt.file === "src/cheat.ts").every((receipt) => receipt.verdict === "REJECT")).toBe(true);
    expect(receipts.find((receipt) => receipt.file === "src/risky.ts")?.verdict).toBe("NEEDS_HUMAN");
    expect(receipts.every((receipt) => receipt.sonar.gate === "SKIPPED_FIXTURE")).toBe(true);
    expect(readdirSync(join(runDir, "patches"))).toEqual(["src-runtime-shift-ts-a1.patch"]);
    expect(existsSync(join(runDir, "items", "src-money-ts", "a1", "checkpoint.json"))).toBe(true);
    expect(existsSync(join(runDir, "items", "src-cheat-ts", "a2"))).toBe(true);
    expect(existsSync(join(runDir, "prompts"))).toBe(false);
    expect(existsSync(join(runDir, "baseline.json"))).toBe(true);
    const state = readState(runDir);
    expect(state?.projectStageErrors).toBe(3);
    expect(state?.perFileStageErrors["src/money.ts"] ?? 0).toBe(0);
    expect(state?.perFileStageErrors["src/runtime-shift.ts"]).toBe(1);
    expect(readMeta(runDir)?.completed).toBe(true);

    // Reports.
    const md = readFileSync(join(runDir, "morning-report.md"), "utf8");
    const html = readFileSync(join(runDir, "morning-report.html"), "utf8");
    expect(md).toContain("FIXTURE / DEMO");
    expect(md).toContain("src/runtime-shift.ts");
    expect(md).toContain("SKIPPED_FIXTURE");
    expect(md).toContain("cheat");
    expect(md).toContain("## Morning Briefing");
    expect(md).toContain("## Omega Memory & Traces");
    expect(md.match(/src\/cheat\.ts needs a human/g)).toHaveLength(1);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("FIXTURE");
    expect(html).toContain("Night Shift Chronicle");
    expect(html).toContain("Dependency-Depth Heat Map");
    expect(html).toContain("drawEdges");
    expect(html).toContain("hero-kpis");
    expect(existsSync(join(runDir, "omega-memory.json"))).toBe(true);
    expect(existsSync(join(runDir, "omega-traces.jsonl"))).toBe(true);
    const data = collectReportData(runDir);
    expect(data.meta.mode).toBe("fixture");

    // Audit passes and the completed run is idempotent.
    const audit = runAudit(runDir);
    expect(audit.violations).toEqual([]);
    expect(audit.ok).toBe(true);
    const eventsBefore = readEvents(runDir).length;
    const again = await runNightShift(fixtureOptions(work, runDir, expectedDir));
    expect(again.stopReason).toBe("already_completed");
    expect(readEvents(runDir)).toHaveLength(eventsBefore);
  }, 60_000);

  it("stops on the Tirion call budget and can be resumed later", async () => {
    const { work, runDir, expectedDir } = freshFixture();
    const first = await runNightShift(fixtureOptions(work, runDir, expectedDir, { maxTirionCalls: 1, maxAttempts: 2 }));
    expect(first.stopReason).toBe("max_tirion_calls");
    expect(first.accepted).toBe(1);
    expect(first.pending).toBe(4);
    expect(readMeta(runDir)?.completed).toBe(true);
    expect(readState(runDir)?.projectStageErrors).toBe(6);
  }, 60_000);

  it("sends the headline to a webhook and tolerates webhook failure", async () => {
    const { work, runDir, expectedDir } = freshFixture();
    // Run with reports skipped to test writeReports directly.
    await runNightShift(fixtureOptions(work, runDir, expectedDir, { maxAttempts: 1, skipReport: true }));
    expect(existsSync(join(runDir, "morning-report.md"))).toBe(false);
    const posted: string[] = [];
    const okHttp: HttpJson = async (url, request) => {
      posted.push(`${request.method} ${url} ${request.body ?? ""}`);
      return { status: 204, data: null };
    };
    const sent = await writeReports(runDir, { webhookUrl: "https://hooks.example.test/abc", http: okHttp });
    expect(sent.webhookSent).toBe(true);
    expect(posted[0]).toContain("https://hooks.example.test/abc");
    expect(JSON.parse(posted[0]!.split(" ").slice(2).join(" "))).toHaveProperty("content");
    const failed = await writeReports(runDir, {
      webhookUrl: "https://hooks.example.test/abc",
      http: async () => {
        throw new Error("down");
      },
    });
    expect(failed.webhookSent).toBe(false);
    const rejected = await writeReports(runDir, {
      webhookUrl: "https://hooks.example.test/abc",
      http: async () => ({ status: 500, data: null }),
    });
    expect(rejected.webhookSent).toBe(false);
  }, 60_000);
});

describe("kill -9 and resume", () => {
  it("resumes from the Omega checkpoint without repeating the Analyst or the finished item", async () => {
    const { work, runDir, expectedDir } = freshFixture();
    const child = spawn(process.execPath, [TSX_CLI, join(ROOT, "test", "helpers", "fixture-child.ts")], {
      cwd: ROOT,
      env: {
        ...process.env,
        FIXTURE_TARGET: work,
        FIXTURE_RUN: runDir,
        FIXTURE_EXPECTED: expectedDir,
        FIXTURE_SLOW_MS: "4000",
      },
      stdio: "ignore",
      detached: true,
    });
    const nightLog = join(runDir, "night.log");
    const started = Date.now();
    while (Date.now() - started < 25_000) {
      if (existsSync(nightLog) && readFileSync(nightLog, "utf8").includes("item_start src/money.ts attempt=1")) break;
      await new Promise((resolveSleep) => setTimeout(resolveSleep, 100));
    }
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 700));
    const exited = new Promise<void>((resolveExit) => child.once("exit", () => resolveExit()));
    // tsx runs the script in a child process, so kill the whole process tree like a real crash.
    if (process.platform === "win32") {
      const taskkill = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
      spawnSync(taskkill, ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      try {
        process.kill(-(child.pid as number), "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }
    await exited;
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 300));

    const killedEvents = readEvents(runDir);
    expect(killedEvents.some((event) => event.itemId === "src/money.ts" && event.stage === "item")).toBe(false);
    expect(attemptPosition(killedEvents, "src/money.ts")).toEqual({ attempt: 1, inFlight: true });
    expect(killedEvents.some((event) => event.stage === "analyst" && event.status === "done")).toBe(true);

    const summary = await runNightShift(fixtureOptions(work, runDir, expectedDir, { maxAttempts: 2 }));
    expect(summary.accepted).toBe(2);
    expect(summary.stopReason).toBe("queue_exhausted");
    const events = readEvents(runDir);
    const resumes = events.filter((event) => event.itemId === "src/money.ts" && event.status === "resumed");
    expect(resumes).toHaveLength(1);
    const resumeNext = (resumes[0]?.data as { next?: string[] } | undefined)?.next ?? [];
    expect(resumeNext).toContain("typist");
    expect(resumes[0]?.note).toContain("from");
    expect(events.filter((event) => event.itemId === "src/money.ts" && event.stage === "analyst" && event.status === "done")).toHaveLength(1);
    expect(events.filter((event) => event.itemId === "src/money.ts" && event.stage === "typist" && event.status === "done")).toHaveLength(1);
    expect(readHeartbeats(runDir).length).toBeGreaterThan(0);
    const audit = runAudit(runDir);
    expect(audit.violations).toEqual([]);
    expect(audit.ok).toBe(true);
  }, 90_000);
});

describe("real-mode Sonar gate with mocked GitHub/Sonar HTTP", () => {
  it("rejects on a red pull-request gate, retries, accepts on green and keeps only the green commit", async () => {
    const root = tempDir();
    const work = join(root, "target");
    const runDir = join(root, "run");
    const bare = join(root, "remote.git");
    const expectedDir = EXPECTED;
    setupFixtureRepo(work, SOURCE);
    git(root, ["init", "-q", "--bare", bare]);
    git(work, ["remote", "add", "origin", "https://github.com/ketarora/swagger.git"]);
    git(work, ["config", `url.${bare}.insteadOf`, "https://github.com/ketarora/swagger.git"]);
    const base = currentHead(work);

    const calls: string[] = [];
    let gateCalls = 0;
    let prExists = false;
    const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (url.includes("api.github.com/repos/ketarora/swagger/pulls")) {
        if (method === "GET") {
          return json(prExists ? [{ number: 1, html_url: "https://github.com/ketarora/swagger/pull/1", body: null }] : []);
        }
        if (method === "POST") {
          prExists = true;
          return json({ number: 1, html_url: "https://github.com/ketarora/swagger/pull/1" }, 201);
        }
        return json({});
      }
      if (url.includes("/api/project_pull_requests/list")) {
        const head = git(work, ["rev-parse", "night-shift/staging"]).stdout.trim();
        return json({
          pullRequests: [
            {
              key: "1",
              analysisDate: "2026-12-22T00:00:00Z",
              commit: { sha: head },
              status: { qualityGateStatus: gateCalls >= 2 ? "OK" : "ERROR" },
            },
          ],
        });
      }
      if (url.includes("/api/qualitygates/project_status")) {
        gateCalls += 1;
        return json({
          projectStatus: {
            status: gateCalls === 1 ? "ERROR" : "OK",
            conditions:
              gateCalls === 1
                ? [{ metricKey: "new_coverage", status: "ERROR", actualValue: "40.0", errorThreshold: "80" }]
                : [{ metricKey: "new_coverage", status: "OK", actualValue: "91.0", errorThreshold: "80" }],
          },
        });
      }
      if (url.includes("/api/issues/search")) {
        return json({
          issues: [{ rule: "typescript:S4323", message: "Use a type alias instead", component: "ketarora_swagger:src/money.ts", line: 1, severity: "MINOR" }],
        });
      }
      return json({}, 404);
    }) as typeof fetch;

    try {
      const summary = await runNightShift(
        fixtureOptions(work, runDir, expectedDir, {
          mode: "real",
          maxAttempts: 2,
          maxTirionCalls: 2,
          testCommand: "node test/run.ts",
          sonar: {
            enabled: true,
            hostUrl: "https://sonarcloud.io",
            token: "sonar-token",
            projectKey: "ketarora_swagger",
            timeoutMs: 5000,
            pollMs: 1,
          },
        }),
      );
      expect(summary.stopReason).toBe("max_tirion_calls");
      expect(summary.accepted).toBe(1);
      const receipts = readReceipts(runDir);
      const money = receipts.filter((receipt) => receipt.file === "src/money.ts");
      expect(money).toHaveLength(2);
      expect(money[0]?.sonar.gate).toBe("ERROR");
      expect(money[1]?.sonar.gate).toBe("OK");
      expect(money[1]?.sonar.pr).toBe(1);
      expect(money[1]?.sonar.url).toBe("https://github.com/ketarora/swagger/pull/1");
      const ledger = readEvents(runDir);
      const failedAttempt = ledger.find((event) => event.itemId === "src/money.ts" && event.stage === "attempt" && event.status === "failed");
      expect(failedAttempt?.note).toContain("sonar: new_coverage = 40.0");
      expect(failedAttempt?.note).toContain("typescript:S4323");
      const nextReasons = JSON.parse(readFileSync(join(runDir, "items", "src-money-ts", "a2", "reasons.json"), "utf8")) as string[];
      expect(nextReasons.join("\n")).toContain("new_coverage");
      // Only the green attempt is on staging and on the remote.
      expect(git(work, ["log", "--format=%B", "main..night-shift/staging"]).stdout).toContain("Ratchet-Item: src/money.ts");
      expect(git(bare, ["log", "--format=%s", "-1", "night-shift/staging"]).stdout.trim()).toBe(
        git(work, ["log", "--format=%s", "-1", "night-shift/staging"]).stdout.trim(),
      );
      expect(git(bare, ["rev-list", "--count", "night-shift/staging"]).stdout.trim()).toBe("2");
      expect(git(work, ["rev-parse", "main"]).stdout.trim()).toBe(base);
      expect(calls.some((call) => call.startsWith("POST https://api.github.com/repos/ketarora/swagger/pulls"))).toBe(true);
      expect(readMeta(runDir)?.sonarGate).toBe(true);
      const audit = runAudit(runDir);
      expect(audit.violations).toEqual([]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 60_000);

  it("waits for a fresh SonarQube analysis key on subsequent commits to the same PR", async () => {
    const root = tempDir();
    const work = join(root, "target");
    const runDir = join(root, "run");
    const bare = join(root, "remote.git");
    const expected = join(root, "expected");
    mkdirSync(join(work, "src"), { recursive: true });
    mkdirSync(join(expected, "src"), { recursive: true });
    writeFileSync(join(work, "package.json"), JSON.stringify({ name: "two-file", private: true }));
    writeFileSync(join(work, "tsconfig.json"), JSON.stringify({ compilerOptions: { noEmit: true }, include: ["src/**/*.ts"] }));
    writeFileSync(join(work, "src", "a.ts"), "export function alpha(x) { return x; }\n");
    writeFileSync(join(work, "src", "b.ts"), "import { alpha } from './a';\nexport function beta(y) { return alpha(y); }\n");
    writeFileSync(join(expected, "src", "a.ts"), "export function alpha(x: number): number { return x; }\n");
    writeFileSync(join(expected, "src", "b.ts"), "import { alpha } from './a';\nexport function beta(y: number): number { return alpha(y); }\n");
    git(work, ["init", "-q", "-b", "main"]);
    git(work, ["config", "core.autocrlf", "false"]);
    git(work, ["config", "user.name", "T"]);
    git(work, ["config", "user.email", "t@e.com"]);
    git(work, ["add", "-A"]);
    git(work, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", "base"]);
    git(root, ["init", "-q", "--bare", bare]);
    git(work, ["remote", "add", "origin", "https://github.com/ketarora/swagger.git"]);
    git(work, ["config", `url.${bare}.insteadOf`, "https://github.com/ketarora/swagger.git"]);

    let prExists = false;
    let betaAnalysisPolls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status });
      if (url.includes("api.github.com/repos/ketarora/swagger/pulls")) {
        if (method === "GET") return json(prExists ? [{ number: 5, html_url: "https://github.com/ketarora/swagger/pull/5", body: null }] : []);
        if (method === "POST") {
          prExists = true;
          return json({ number: 5, html_url: "https://github.com/ketarora/swagger/pull/5" }, 201);
        }
        return json({});
      }
      if (url.includes("/api/project_pull_requests/list")) {
        const head = git(work, ["rev-parse", "night-shift/staging"]).stdout.trim();
        const stagedCount = Number(git(work, ["rev-list", "--count", "main..night-shift/staging"]).stdout.trim());
        if (stagedCount <= 1) {
          return json({
            pullRequests: [{ key: "5", analysisDate: "2026-12-22T00:00:00Z", commit: { sha: head } }],
          });
        }
        betaAnalysisPolls += 1;
        const fresh = betaAnalysisPolls >= 3;
        return json({
          pullRequests: [
            {
              key: "5",
              analysisDate: fresh ? "2026-12-22T00:01:00Z" : "2026-12-22T00:00:00Z",
              commit: { sha: fresh ? head : "oldsha" },
            },
          ],
        });
      }
      if (url.includes("/api/qualitygates/project_status")) {
        return json({ projectStatus: { status: "OK", conditions: [] } });
      }
      return json({}, 404);
    }) as typeof fetch;

    try {
      const summary = await runNightShift(
        fixtureOptions(work, runDir, expected, {
          mode: "real",
          maxAttempts: 1,
          testCommand: "node -e 0",
          sonar: { enabled: true, hostUrl: "https://sonarcloud.io", token: "tok", projectKey: "ketarora_swagger", timeoutMs: 5000, pollMs: 1 },
        }),
      );
      expect(summary.accepted).toBe(2);
      expect(betaAnalysisPolls).toBeGreaterThanOrEqual(3);
      const receipts = readReceipts(runDir);
      expect(receipts.find((r) => r.file === "src/a.ts")?.sonar.analysisKey).toContain("2026-12-22T00:00:00Z");
      expect(receipts.find((r) => r.file === "src/b.ts")?.sonar.analysisKey).toContain("2026-12-22T00:01:00Z");
      expect(runAudit(runDir).violations).toEqual([]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 60_000);
});

describe("real-mode Sonar gate: timeout is never a pass", () => {
  it("holds the item as HELD_SONAR and rolls the staging branch back when the gate never decides", async () => {
    const root = tempDir();
    const work = join(root, "target");
    const runDir = join(root, "run");
    const bare = join(root, "remote.git");
    setupFixtureRepo(work, SOURCE);
    git(root, ["init", "-q", "--bare", bare]);
    git(work, ["remote", "add", "origin", "https://github.com/ketarora/swagger.git"]);
    git(work, ["config", `url.${bare}.insteadOf`, "https://github.com/ketarora/swagger.git"]);
    const base = currentHead(work);
    let prExists = false;
    let gateCalls = 0;
    const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("api.github.com/repos/ketarora/swagger/pulls")) {
        if (method === "GET") {
          return json(prExists ? [{ number: 9, html_url: "https://github.com/ketarora/swagger/pull/9", body: null }] : []);
        }
        if (method === "POST") {
          prExists = true;
          return json({ number: 9, html_url: "https://github.com/ketarora/swagger/pull/9" }, 201);
        }
        return json({});
      }
      if (url.includes("/api/qualitygates/project_status")) {
        gateCalls += 1;
        return json({ projectStatus: { status: "NONE", conditions: [] } });
      }
      return json({}, 404);
    }) as typeof fetch;
    try {
      const summary = await runNightShift(
        fixtureOptions(work, runDir, EXPECTED, {
          mode: "real",
          maxAttempts: 3,
          maxTirionCalls: 1,
          testCommand: "node test/run.ts",
          sonar: {
            enabled: true,
            hostUrl: "https://sonarcloud.io",
            token: "sonar-token",
            projectKey: "ketarora_swagger",
            timeoutMs: 30,
            pollMs: 1,
          },
        }),
      );
      expect(summary.heldSonar).toBe(1);
      expect(summary.accepted).toBe(0);
      expect(summary.stopReason).toBe("max_tirion_calls");
      expect(gateCalls).toBeGreaterThan(0);
      const receipt = readReceipts(runDir)[0];
      expect(receipt?.verdict).toBe("ACCEPT_TYPE_ONLY");
      expect(receipt?.sonar.gate).toBe("TIMEOUT");
      expect(receipt?.sonar.pr).toBe(9);
      expect(receipt?.sonar.note).toContain("no gate decision");
      const held = readEvents(runDir).find((event) => event.itemId === "src/money.ts" && event.stage === "item" && event.status === "held_sonar");
      expect(held?.note).toContain("pull-request gate TIMEOUT");
      // The commit was rolled back locally and on the remote: staging == main again.
      expect(git(work, ["rev-parse", "night-shift/staging"]).stdout.trim()).toBe(base);
      expect(git(bare, ["rev-parse", "night-shift/staging"]).stdout.trim()).toBe(base);
      expect(git(work, ["rev-parse", "main"]).stdout.trim()).toBe(base);
      const audit = runAudit(runDir);
      expect(audit.violations).toEqual([]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 60_000);
});

describe("audit invariants", () => {
  async function finishedRun(): Promise<{ work: string; runDir: string }> {
    const { work, runDir, expectedDir } = freshFixture();
    await runNightShift(fixtureOptions(work, runDir, expectedDir, { maxAttempts: 1 }));
    return { work, runDir };
  }

  it("reports a missing run directory", () => {
    const result = runAudit(join(tempDir(), "nothing"));
    expect(result.ok).toBe(false);
    expect(result.violations[0]).toContain("run-meta.json is missing");
  });

  it("catches duplicate done events, bad receipts and a disabled real gate", async () => {
    const { work, runDir } = await finishedRun();
    const dup = cloneRun(runDir);
    rewriteEvents(dup, (events) => {
      const done = events.find((event) => event.status === "done" && event.idemKey !== undefined);
      events.push({ ...done });
    });
    expect(runAudit(dup, { targetDir: work }).violations.join("\n")).toContain("A1: 2 done events share idempotency key");

    const badReceipt = cloneRun(runDir);
    const receiptFile = join(badReceipt, "receipts", "src-money-ts-a1.json");
    const receipt = JSON.parse(readFileSync(receiptFile, "utf8")) as { verdict: string };
    receipt.verdict = "REJECT";
    writeFileSync(receiptFile, JSON.stringify(receipt));
    expect(runAudit(badReceipt, { targetDir: work }).violations.join("\n")).toContain("A2: src/money.ts is DONE");

    const real = cloneRun(runDir);
    rewriteEvents(real, (events) => {
      for (const event of events) if (event.stage === "run" || event.stage === "attempt" || event.stage === "item") void event;
    });
    const metaFile = join(real, "run-meta.json");
    const meta = JSON.parse(readFileSync(metaFile, "utf8")) as { mode: string; sonarGate: boolean };
    meta.mode = "real";
    meta.sonarGate = false;
    writeFileSync(metaFile, JSON.stringify(meta));
    expect(runAudit(real, { targetDir: work }).violations.join("\n")).toContain("A2: real run finished with the SonarQube gate disabled");
  });

  it("catches a raised ratchet, stale staging commits, main commits and bad resume points", async () => {
    const { work, runDir } = await finishedRun();
    const ratchet = cloneRun(runDir);
    const baselineFile = join(ratchet, "baseline.json");
    const baseline = JSON.parse(readFileSync(baselineFile, "utf8")) as { stageErrors: number };
    baseline.stageErrors = 0;
    writeFileSync(baselineFile, JSON.stringify(baseline));
    const receiptFile = join(ratchet, "receipts", "src-money-ts-a1.json");
    const receipt = JSON.parse(readFileSync(receiptFile, "utf8")) as { tsc: { projectAfter: number; projectBefore: number } };
    receipt.tsc.projectAfter = 9;
    receipt.tsc.projectBefore = 10;
    writeFileSync(receiptFile, JSON.stringify(receipt));
    const raised = runAudit(ratchet, { targetDir: work }).violations.join("\n");
    expect(raised).toContain("A3:");

    const stale = cloneRun(runDir);
    rewriteEvents(stale, (events) => {
      for (let i = events.length - 1; i >= 0; i -= 1) {
        if (events[i]?.itemId === "src/format.ts" && events[i]?.stage === "item") events.splice(i, 1);
      }
    });
    expect(runAudit(stale, { targetDir: work }).violations.join("\n")).toContain("src/format.ts");

    const mainTouched = cloneRun(runDir);
    git(work, ["checkout", "-q", "main"]);
    writeFileSync(join(work, "sneaky.txt"), "x\n");
    git(work, ["add", "sneaky.txt"]);
    git(work, ["-c", "user.name=T", "-c", "user.email=t@e.com", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "ratchet: sneaky\n\nRatchet-Item: sneaky.ts"]);
    git(work, ["checkout", "-q", "night-shift/staging"]);
    expect(runAudit(mainTouched, { targetDir: work }).violations.join("\n")).toContain("A4:");

    const badResume = cloneRun(runDir);
    rewriteEvents(badResume, (events) => {
      events.push({
        ts: new Date().toISOString(),
        runId: "r",
        itemId: "src/money.ts",
        stage: "attempt",
        attempt: 2,
        status: "resumed",
        note: "",
      });
    });
    expect(runAudit(badResume, { targetDir: work }).violations.join("\n")).toContain("A6:");

    const noTarget = runAudit(runDir, { targetDir: join(tempDir(), "gone") });
    expect(noTarget.ok).toBe(true);
    expect(noTarget.notes.join("\n")).toContain("git checks");
  });

  it("catches heartbeat gaps, unfinished runs, over-budget runs and real mode without Sonar", async () => {
    const { work, runDir } = await finishedRun();
    const gap = cloneRun(runDir);
    writeFileSync(join(gap, "heartbeat.log"), "2026-01-01T00:00:00.000Z alive item=a\n2026-01-01T01:00:00.000Z alive item=b\n");
    expect(runAudit(gap, { targetDir: work }).violations.join("\n")).toContain("A5: heartbeat gap");
    rewriteEvents(gap, (events) => {
      events.push({
        ts: "2026-01-01T00:30:00.000Z",
        runId: "r",
        itemId: "src/money.ts",
        stage: "attempt",
        attempt: 1,
        status: "resumed",
        note: "from typist",
        data: { next: ["typist"] },
      });
    });
    expect(runAudit(gap, { targetDir: work }).violations.filter((v) => v.startsWith("A5: heartbeat gap"))).toEqual([]);

    const emptyBeats = cloneRun(runDir);
    writeFileSync(join(emptyBeats, "heartbeat.log"), "");
    expect(runAudit(emptyBeats, { targetDir: work }).violations.join("\n")).toContain("A5: heartbeat.log has no heartbeat lines");

    const unfinished = cloneRun(runDir);
    const metaFile = join(unfinished, "run-meta.json");
    const meta = JSON.parse(readFileSync(metaFile, "utf8")) as Record<string, unknown>;
    delete meta.endedAt;
    meta.maxTirionCalls = 1;
    meta.startedAt = "2020-01-01T00:00:00.000Z";
    writeFileSync(metaFile, JSON.stringify(meta));
    const unfinishedResult = runAudit(unfinished, { targetDir: work });
    expect(unfinishedResult.violations.join("\n")).toContain("A5: run has no endedAt");
    expect(unfinishedResult.violations.join("\n")).toContain("A7: 4 Tirion calls exceeded the cap of 1");
  });

  it("flags ledger events after endedAt and an over-long wall clock", async () => {
    const { work, runDir } = await finishedRun();
    const late = cloneRun(runDir);
    rewriteEvents(late, (events) => {
      events.push({ ts: "2099-01-01T00:00:00.000Z", runId: "r", itemId: "run", stage: "run", status: "done" });
    });
    expect(runAudit(late, { targetDir: work }).violations.join("\n")).toContain("A5: ledger has events after endedAt");

    const slow = cloneRun(runDir);
    const metaFile = join(slow, "run-meta.json");
    const meta = JSON.parse(readFileSync(metaFile, "utf8")) as Record<string, unknown>;
    meta.maxMinutes = 1;
    meta.startedAt = "2020-01-01T00:00:00.000Z";
    meta.endedAt = "2020-01-01T00:10:00.000Z";
    writeFileSync(metaFile, JSON.stringify(meta));
    expect(runAudit(slow, { targetDir: work }).violations.join("\n")).toContain("A7: wall clock");
  });
});

describe("preflight", () => {
  it("passes in fixture mode and fails on dirty or missing targets", async () => {
    const { work } = freshFixture();
    const result = await runPreflight({
      env: {},
      targetDir: work,
      mode: "fixture",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
    });
    expect(result.ok).toBe(true);
    expect(formatPreflight(result)).toContain("preflight: READY");
    expect(result.checks.map((check) => check.name)).toEqual(["node", "target", "clean", "tsc", "baseline tests", "fixture"]);
    expect(result.checks.find((check) => check.name === "tsc")?.detail).toContain("10 across 5 queued files");

    writeFileSync(join(work, "dirty.txt"), "x");
    const dirty = await runPreflight({ env: {}, targetDir: work, mode: "fixture", testCommand: "node test/run.ts", testTimeoutMs: 30_000 });
    expect(dirty.ok).toBe(false);
    expect(dirty.checks.find((check) => check.name === "clean")?.ok).toBe(false);

    const missing = await runPreflight({ env: {}, targetDir: join(tempDir(), "nope"), mode: "fixture", testCommand: "node test/run.ts", testTimeoutMs: 1000 });
    expect(missing.ok).toBe(false);
    expect(formatPreflight(missing)).toContain("preflight: NOT READY");
  }, 60_000);

  it("checks Tirion, Sonar and GitHub in real mode with mocked HTTP", async () => {
    const { work } = freshFixture();
    git(work, ["remote", "add", "origin", "https://github.com/ketarora/swagger.git"]);
    const binDir = tempDir("ratchet-bin-");
    const tirionBin = process.platform === "win32" ? join(binDir, "fake-tirion.cmd") : join(binDir, "fake-tirion.sh");
    if (process.platform === "win32") {
      writeFileSync(tirionBin, "@echo off\r\necho tirion 0.5.0-test\r\n");
    } else {
      writeFileSync(tirionBin, "#!/bin/sh\necho 'tirion 0.5.0-test'\n");
      chmodSync(tirionBin, 0o755);
    }
    const calls: string[] = [];
    const http: HttpJson = async (url) => {
      calls.push(url);
      if (url.includes("api.github.com")) {
        return { status: 200, data: { default_branch: "main", permissions: { push: true } } };
      }
      if (url.includes("projectKey=ketarora_swagger")) {
        return { status: 200, data: { projectStatus: { status: "OK" } } };
      }
      return { status: 200, data: { projectStatus: { status: "ERROR", conditions: [] } } };
    };
    const env: NodeJS.ProcessEnv = {
      TIRION_BIN: tirionBin,
      SONAR_TOKEN: "sonar-token",
      SONAR_HOST_URL: "https://sonarcloud.io",
      SONAR_TARGET_PROJECT_KEY: "ketarora_swagger",
      SONAR_PROJECT_KEY: "ketarora_ratchet",
      GITHUB_TOKEN: "gh-token",
      OMEGA_LIVE_MODEL: "openai-compatible:test-model",
    };
    const result = await runPreflight({
      env,
      targetDir: work,
      mode: "real",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
      http,
    });
    expect(result.checks.map((check) => [check.name, check.ok])).toEqual([
      ["node", true],
      ["target", true],
      ["clean", true],
      ["tsc", true],
      ["baseline tests", true],
      ["tirion", true],
      ["omega analyst", true],
      ["sonar target gate", true],
      ["sonar own project", true],
      ["github", true],
      ["owner / repo token", true],
    ]);
    expect(result.checks.find((check) => check.name === "tirion")?.detail).toContain("0.5.0-test");
    expect(result.checks.find((check) => check.name === "omega analyst")?.detail).toContain("openai-compatible:test-model");
    expect(result.checks.find((check) => check.name === "sonar own project")?.detail).toContain("ERROR");
    expect(calls.some((url) => url.includes("api.github.com/repos/ketarora/swagger"))).toBe(true);

    const denied = await runPreflight({
      env: { ...env, GITHUB_TOKEN: "", SONAR_TOKEN: "" },
      targetDir: work,
      mode: "real",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
      http: async () => ({ status: 403, data: null }),
    });
    expect(denied.ok).toBe(false);
    expect(denied.checks.find((check) => check.name === "github")?.ok).toBe(false);
    expect(denied.checks.find((check) => check.name === "sonar target gate")?.ok).toBe(false);

    const wrongBranch = await runPreflight({
      env,
      targetDir: work,
      mode: "real",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
      http: async (url) => {
        if (url.includes("api.github.com")) {
          return { status: 200, data: { default_branch: "master", permissions: { push: true } } };
        }
        return { status: 200, data: { projectStatus: { status: "OK" } } };
      },
    });
    expect(wrongBranch.ok).toBe(false);
    expect(wrongBranch.checks.find((check) => check.name === "github")?.ok).toBe(false);
    expect(wrongBranch.checks.find((check) => check.name === "github")?.detail).toContain("set RATCHET_BASE_BRANCH=master");
    const fixedBranch = await runPreflight({
      env: { ...env, RATCHET_BASE_BRANCH: "master" },
      targetDir: work,
      mode: "real",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
      http: async (url) => {
        if (url.includes("api.github.com")) {
          return { status: 200, data: { default_branch: "master", permissions: { push: true } } };
        }
        return { status: 200, data: { projectStatus: { status: "OK" } } };
      },
    });
    expect(fixedBranch.checks.find((check) => check.name === "github")?.ok).toBe(true);

    const noRemote = freshFixture();
    const gated = await runPreflight({
      env: { ...env, TIRION_BIN: "/nonexistent/tirion" },
      targetDir: noRemote.work,
      mode: "real",
      testCommand: "node test/run.ts",
      testTimeoutMs: 30_000,
      http: async () => {
        throw new Error("offline");
      },
    });
    expect(gated.ok).toBe(false);
    expect(gated.checks.find((check) => check.name === "github")?.detail).toContain("not a GitHub repository");
    expect(gated.checks.find((check) => check.name === "tirion")?.ok).toBe(false);
    expect(gated.checks.find((check) => check.name === "sonar target gate")?.detail).toContain("cannot read");
    expect(runTargetTsc(work, { flag: true }).stageErrors).toBeGreaterThan(0);
  }, 60_000);
});
