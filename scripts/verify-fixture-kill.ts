import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runAudit } from "../src/audit";
import { attemptPosition, readEvents } from "../src/ledger";

/**
 * FIXTURE/DEMO check: start the fixture night shift, kill -9 the whole process while the
 * scripted typist is working, resume, and prove the Analyst was not repeated and the audit passes.
 * Run with: npm run verify:fixture
 */
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DEMO = join(ROOT, ".ratchet-demo");
const RUN_DIR = join(DEMO, "run");
const TSX = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const CLI = join(ROOT, "src", "cli.ts");

function fail(message: string): never {
  process.stderr.write(`FIXTURE CHECK FAILED: ${message}\n`);
  process.exit(1);
}

function killTree(pid: number, child: ReturnType<typeof spawn>): void {
  if (process.platform === "win32") {
    const taskkill = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

function runCli(args: string[], killAfterStart: boolean): Promise<number> {
  return new Promise((resolveExit) => {
    const child = spawn(process.execPath, [TSX, CLI, ...args], {
      cwd: ROOT,
      stdio: "ignore",
      detached: process.platform !== "win32",
      windowsHide: true,
    });
    child.once("exit", (code) => resolveExit(code ?? 1));
    if (!killAfterStart) return;
    const nightLog = join(RUN_DIR, "night.log");
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const text = existsSync(nightLog) ? readFileSync(nightLog, "utf8") : "";
      if (text.includes("item_start src/money.ts attempt=1")) {
        clearInterval(timer);
        setTimeout(() => {
          killTree(child.pid as number, child);
        }, 700);
      } else if (Date.now() - startedAt > 30_000) {
        clearInterval(timer);
        fail("the fixture run never reached item_start src/money.ts");
      }
    }, 100);
  });
}

rmSync(DEMO, { recursive: true, force: true });
process.stdout.write("FIXTURE/DEMO: starting the shift with a slow scripted typist...\n");
await runCli(["demo-fixture", "--fresh", "--slow-ms", "5000", "--heartbeat", "3"], true);
await new Promise((resolveSleep) => setTimeout(resolveSleep, 400));

const killedEvents = readEvents(RUN_DIR);
const position = attemptPosition(killedEvents, "src/money.ts");
if (!position.inFlight || position.attempt !== 1) fail("expected src/money.ts attempt 1 to be in flight after kill -9");
if (killedEvents.some((event) => event.itemId === "src/money.ts" && event.stage === "item" && event.status === "done")) {
  fail("src/money.ts finished before the kill; the fixture typist was not slow enough");
}
process.stdout.write("FIXTURE/DEMO: killed the process while the typist was working; resuming...\n");

const exitCode = await runCli(["demo-fixture", "--heartbeat", "3"], false);
if (exitCode !== 0) fail(`resume exited ${exitCode}`);

const events = readEvents(RUN_DIR);
const resumes = events.filter((event) => event.itemId === "src/money.ts" && event.stage === "attempt" && event.status === "resumed");
if (resumes.length !== 1) fail(`expected 1 resume event for src/money.ts, found ${resumes.length}`);
const next = ((resumes[0]?.data as { next?: string[] } | undefined)?.next ?? []).join(",");
if (!next.includes("typist")) fail(`resume did not start at the typist (next=${next || "empty"})`);
const analystDone = events.filter(
  (event) => event.itemId === "src/money.ts" && event.stage === "analyst" && event.status === "done",
).length;
if (analystDone !== 1) fail(`Analyst ran ${analystDone} times for src/money.ts; expected exactly once`);
const audit = runAudit(RUN_DIR);
for (const violation of audit.violations) process.stderr.write(`VIOLATION ${violation}\n`);
if (!audit.ok) fail("audit reported violations after resume");
process.stdout.write(`FIXTURE/DEMO: resumed from ${next}; Analyst ran once; audit passed (A1-A7)\n`);
process.stdout.write(`FIXTURE CHECK PASSED — artifacts in ${RUN_DIR}\n`);
