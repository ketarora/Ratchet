import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertionCount,
  countAnyTokens,
  countSuppressions,
  isAllowedTargetFile,
  isTestFile,
  removedAssertionsProblem,
  scanAddedLines,
  scopeProblems,
} from "../src/anticheat";
import {
  analystModelSpec,
  buildAnalystPrompt,
  createAnalystModel,
  isLiveAnalystConfigured,
  parseAnalystReply,
  scriptedAnalyst,
  scriptedAnalystFromPrompt,
} from "../src/analyst";
import { runCommandLine, runProcess, splitCommand } from "../src/commands";
import {
  flagBool,
  flagNumber,
  flagString,
  loadDotEnvFile,
  parseArgs,
  runOptionsFromEnv,
} from "../src/config";
import {
  buildReceipt,
  cyclomaticComplexity,
  explicitAnyCount,
  judgeChange,
  receiptIdFor,
  type JudgeInput,
  type ReceiptFacts,
} from "../src/court";
import { diffAddedLines } from "../src/diff";
import { compareEmit, loadCompilerOptions, safeLoadCompilerOptions } from "../src/emit";
import {
  commitFile,
  commitMessage,
  changedFiles,
  changedFilesVs,
  currentBranch,
  currentHead,
  diffAgainst,
  ensurePullRequest,
  git,
  hasCommitForItem,
  parseGitHubRepo,
  pushBranch,
  readFileAt,
  remoteUrl,
  resetHard,
  workingDiff,
} from "../src/git";
import { heartbeatGaps, heartbeatLine, parseHeartbeats, readHeartbeats } from "../src/heartbeat";
import {
  appendEvent,
  attemptPosition,
  finalStatus,
  hasDone,
  idemKey,
  newRunId,
  readEvents,
  readMeta,
  readState,
  writeMeta,
  writeState,
} from "../src/ledger";
import { buildQueue, fileImports, isWithin, listProjectFiles, riskSignalsFor, targetExists, toPosix } from "../src/mapper";
import {
  describeFailedConditions,
  fetchJson,
  sonarFileIssues,
  sonarLatestPrAnalysis,
  sonarProjectStatus,
  sonarPullRequestIssues,
  waitForPullRequestGate,
  type HttpJson,
} from "../src/sonar";
import {
  buildComicPanels,
  buildDossierNodes,
  buildVoiceScript,
  renderInteractiveDossierSections,
} from "../src/dossier";
import {
  createRunMemoryStore,
  extractExportedSignatures,
  installRunTraceSink,
  readMemorySummary,
  readTraceSummary,
  recallContextHints,
  rememberAcceptedChange,
  rememberLesson,
  traced,
} from "../src/memory";
import { isStageErrorCode, parseTscOutput, runTargetTsc, summarizeTsc } from "../src/tsc";
import { buildTypistPrompt, runFixtureTypist, runTirionTypist, tirionArgs } from "../src/typist";
import type { AttemptMetrics, QueueItem, RunMeta, RunState } from "../src/types";
import {
  appendLine,
  atomicWrite,
  extractJsonObject,
  fillTemplate,
  formatDuration,
  nowIso,
  readJson,
  readText,
  sha256,
  shortHash,
  slug,
  truncate,
  writeJson,
} from "../src/util";

const ROOT = join(import.meta.dirname, "..");
const FIXTURE = join(ROOT, "fixtures", "mini-ts");
const EXPECTED = join(ROOT, "fixtures", "mini-ts-expected");

const tempDirs: string[] = [];
function tempDir(prefix = "ratchet-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function gitRepo(): { dir: string; head: string } {
  const dir = tempDir("ratchet-git-");
  git(dir, ["init", "-q", "-b", "main"]);
  git(dir, ["config", "user.name", "Test"]);
  git(dir, ["config", "user.email", "test@example.com"]);
  writeFileSync(join(dir, "a.txt"), "one\n");
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "b.ts"), "export const b = 1;\n");
  git(dir, ["add", "-A"]);
  git(dir, ["-c", "commit.gpgsign=false", "commit", "-q", "-m", "base"]);
  return { dir, head: currentHead(dir) };
}

describe("util", () => {
  it("hashes, slugs, truncates and formats", () => {
    expect(sha256("abc")).toHaveLength(64);
    expect(shortHash("abc", 10)).toHaveLength(10);
    expect(slug("src/Foo Bar.ts")).toBe("src-foo-bar-ts");
    expect(slug("!!!")).toBe("item");
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 10)).toBe("abc");
    expect(formatDuration(500)).toBe("500ms");
    expect(formatDuration(3200)).toBe("3.2s");
    expect(formatDuration(252000)).toBe("4m 12s");
    expect(formatDuration(3_780_000)).toBe("1h 03m");
    expect(nowIso()).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("reads, writes and appends files atomically", () => {
    const dir = tempDir();
    const path = join(dir, "nested", "file.json");
    atomicWrite(path, "x");
    expect(readText(path)).toBe("x");
    writeJson(path, { a: 1 });
    expect(readJson<{ a: number }>(path)).toEqual({ a: 1 });
    expect(readJson(join(dir, "missing.json"))).toBeNull();
    writeFileSync(join(dir, "bad.json"), "{not json");
    expect(readJson(join(dir, "bad.json"))).toBeNull();
    expect(readText(join(dir, "nope.txt"))).toBeNull();
    appendLine(join(dir, "lines.log"), "one");
    appendLine(join(dir, "lines.log"), "two\n");
    expect(readText(join(dir, "lines.log"))).toBe("one\ntwo\n");
  });

  it("extracts JSON objects from prose and fences", () => {
    expect(extractJsonObject('```json\n{"plan":"x","nested":{"a":[1,2]}}\n```')).toEqual({
      plan: "x",
      nested: { a: [1, 2] },
    });
    expect(extractJsonObject('noise {"s":"a } brace \\" quote"} tail')).toEqual({ s: 'a } brace " quote' });
    expect(extractJsonObject("no json here")).toBeNull();
    expect(extractJsonObject("{broken")).toBeNull();
    expect(extractJsonObject("[1,2]")).toBeNull();
  });

  it("fills templates and keeps unknown placeholders", () => {
    expect(fillTemplate("Hi {{name}} {{missing}}", { name: "Ketan" })).toBe("Hi Ketan {{missing}}");
  });
});

describe("diff and anticheat", () => {
  it("finds added lines only", () => {
    const before = "a\nb\nc\n";
    const after = "a\nb changed\nc\nd\n";
    const added = diffAddedLines(before, after);
    expect(added.map((line) => line.text)).toEqual(["b changed", "d"]);
    expect(added[0]?.line).toBe(2);
    expect(diffAddedLines("same", "same")).toEqual([]);
    expect(diffAddedLines("", "new")).toEqual([{ line: 1, text: "new" }]);
  });

  it("flags cheat patterns on added lines", () => {
    const patterns = (text: string): string[] => scanAddedLines(diffAddedLines("", text)).map((f) => f.pattern);
    expect(patterns("const x = value as any;")).toContain("as any");
    expect(patterns("function f(v: any) {}")).toContain("type any");
    expect(patterns("const a: any[] = [];")).toEqual(expect.arrayContaining(["type any", "any[]"]));
    expect(patterns("const a: Array<any> = [];")).toContain("Array<any>");
    expect(patterns("const a: Record<string, any> = {};")).toContain("Record<..., any>");
    expect(patterns("const x = unknownValue as unknown as string;")).toContain("as unknown as");
    expect(patterns("// @ts-ignore")).toContain("@ts-ignore");
    expect(patterns("// @ts-expect-error")).toContain("@ts-expect-error");
    expect(patterns("// @ts-nocheck")).toContain("@ts-nocheck");
    expect(patterns("// eslint-disable-next-line")).toContain("eslint-disable");
    expect(patterns("// biome-ignore lint")).toContain("biome-ignore");
    expect(patterns("// NOSONAR")).toContain("NOSONAR");
    expect(patterns("// noinspection")).toContain("noinspection");
    expect(patterns("it.skip('x', () => {})")).toContain("skipped test");
    expect(patterns("xdescribe('x', () => {})")).toContain("skipped test");
    expect(patterns("describe('x', () => {})")).toEqual([]);
  });

  it("checks scope, test files, assertions and counters", () => {
    expect(scopeProblems(["src/a.ts"], "src/a.ts")).toEqual([]);
    expect(scopeProblems(["src/a.ts", "src/b.ts"], "src/a.ts")).toEqual([
      "scope: unexpected file changes: src/b.ts",
    ]);
    expect(scopeProblems(["src/a.ts"], "package.json")[0]).toContain("not an editable TypeScript source file");
    expect(isAllowedTargetFile("src/a.ts")).toBe(true);
    expect(isAllowedTargetFile("src/a.d.ts")).toBe(false);
    expect(isAllowedTargetFile("tsconfig.json")).toBe(false);
    expect(isAllowedTargetFile("../a.ts")).toBe(false);
    expect(isAllowedTargetFile("lib/a.tsx")).toBe(true);

    expect(isTestFile("test/run.ts")).toBe(true);
    expect(isTestFile("e2e/app.e2e-spec.ts")).toBe(true);
    expect(isTestFile("src/foo.spec.ts")).toBe(true);
    expect(isTestFile("src/foo.ts")).toBe(false);
    expect(assertionCount("expect(a).toBe(1); assert.equal(b, 2); assertThat(c);")).toBe(3);
    expect(removedAssertionsProblem("expect(a); expect(b);", "expect(a);", "test/x.test.ts")).toContain(
      "removed assertions",
    );
    expect(removedAssertionsProblem("expect(a);", "expect(a); expect(b);", "test/x.test.ts")).toBeNull();
    expect(removedAssertionsProblem("x", "y", "src/a.ts")).toBeNull();
    expect(countAnyTokens("any a: any; b as any; company")).toBe(3);
    expect(countSuppressions("@ts-ignore @ts-expect-error eslint-disable NOSONAR")).toBe(4);
  });
});

describe("court", () => {
  const before = "export function add(a, b) {\n  return a + b;\n}\n";
  const fixed = "export function add(a: number, b: number): number {\n  return a + b;\n}\n";
  const metricsBefore: AttemptMetrics = { fileStageErrors: 2, projectStageErrors: 10, explicitAny: 0 };
  const metricsAfter: AttemptMetrics = { fileStageErrors: 0, projectStageErrors: 8, explicitAny: 0 };

  function judge(overrides: Partial<JudgeInput> = {}): ReturnType<typeof judgeChange> {
    return judgeChange({
      file: "src/math.ts",
      isTestFile: false,
      before,
      after: fixed,
      changedFiles: ["src/math.ts"],
      emitIdentical: true,
      metricsBefore,
      metricsAfter,
      complexityBefore: cyclomaticComplexity(before, "src/math.ts"),
      complexityAfter: cyclomaticComplexity(fixed, "src/math.ts"),
      tests: { baselinePassed: true, ran: true, passed: true, total: 9, durationMs: 12 },
      ...overrides,
    });
  }

  it("counts cyclomatic complexity", () => {
    expect(cyclomaticComplexity("const a = 1;")).toBe(0);
    expect(cyclomaticComplexity("if (a) {} else if (b) {}\nconst c = a && b || c;\nfor (;;) {}\nswitch (a) { case 1: break; default: break; }\ntry {} catch {}")).toBe(7);
  });

  it("accepts a clean type-only fix", () => {
    expect(judge().verdict).toBe("ACCEPT_TYPE_ONLY");
    expect(judge({ emitIdentical: false }).verdict).toBe("ACCEPT_RUNTIME_FLAGGED");
  });

  it("rejects every kind of broken proof", () => {
    expect(judge({ after: before }).reasons).toContain("typist made no change to the file");
    expect(judge({ after: "export function add(a: any, b: any): any { return a + b; }" }).reasons.join()).toContain("cheat: type any");
    expect(judge({ metricsAfter: { ...metricsAfter, fileStageErrors: 2 } }).reasons.join()).toContain("did not decrease");
    expect(judge({ metricsAfter: { ...metricsAfter, projectStageErrors: 11 } }).reasons.join()).toContain(
      "project stage errors increased",
    );
    expect(judge({ metricsAfter: { ...metricsAfter, explicitAny: 1 } }).reasons.join()).toContain("explicit any count");
    expect(judge({ metricsAfter: { ...metricsAfter, fileStageErrors: 1 } }).verdict).toBe("ACCEPT_TYPE_ONLY");
    expect(
      judge({ after: "export function add(a: number, b: number): number {\n  if (a) return b;\n  return a + b;\n}\n", complexityAfter: 1 }).reasons.join(),
    ).toContain("complexity: increased");
    expect(judge({ changedFiles: ["src/math.ts", "src/other.ts"] }).reasons.join()).toContain("unexpected file changes");
    expect(judge({ tests: { baselinePassed: false, ran: true, passed: true, total: 1, durationMs: 1 } }).reasons.join()).toContain(
      "baseline suite did not pass",
    );
    expect(judge({ tests: { baselinePassed: true, ran: true, passed: false, total: 1, durationMs: 1 } }).reasons.join()).toContain(
      "suite failed after the change",
    );
    const cheat = judge({ after: "export function add(a: number, b: number): number { return (a as any) + b; }" });
    expect(cheat.verdict).toBe("REJECT");
    expect(cheat.cheat.length).toBeGreaterThan(0);
  });

  it("rejects removed assertions in test files", () => {
    const decision = judge({
      file: "test/math.test.ts",
      isTestFile: true,
      before: "expect(add(1, 2)).toBe(3);\nexpect(add(2, 2)).toBe(4);\n",
      after: "expect(add(1, 2)).toBe(3);\n",
      metricsBefore: { fileStageErrors: 1, projectStageErrors: 1, explicitAny: 0 },
      metricsAfter: { fileStageErrors: 0, projectStageErrors: 0, explicitAny: 0 },
      changedFiles: ["test/math.test.ts"],
    });
    expect(decision.verdict).toBe("REJECT");
    expect(decision.reasons.join()).toContain("removed assertions");
  });

  it("builds deterministic receipts that ignore sonar and test duration", () => {
    const facts: ReceiptFacts = {
      runId: "run-1",
      itemId: "src/math.ts",
      file: "src/math.ts",
      attempt: 1,
      baseSha: "abc123",
      verdict: "ACCEPT_TYPE_ONLY",
      reasons: [],
      before,
      after: fixed,
      emitHashBefore: "h1",
      emitHashAfter: "h1",
      emitIdentical: true,
      metricsBefore,
      metricsAfter,
      complexityBefore: 1,
      complexityAfter: 1,
      cheat: [],
      tests: { baselinePassed: true, ran: true, passed: true, total: 9, durationMs: 10 },
      sonar: { gate: "NONE", newIssues: 0 },
      typist: { provider: "tirion", exitCode: 0, durationMs: 5, changed: true },
      analyst: { source: "scripted", verdict: "PROCEED", risk: "LOW" },
      model: "scripted-analyst",
    };
    const id = receiptIdFor(facts);
    expect(id).toBe(receiptIdFor({ ...facts, tests: { ...facts.tests, durationMs: 999 }, sonar: { gate: "OK", newIssues: 0, pr: 4 } }));
    expect(id).not.toBe(receiptIdFor({ ...facts, after: `${fixed}//x\n` }));
    const receipt = buildReceipt(facts, "2026-01-01T00:00:00.000Z");
    expect(receipt.receiptId).toBe(id);
    expect(receipt.verdict).toBe("ACCEPT_TYPE_ONLY");
    expect(receipt.anyCount).toEqual({ before: 0, after: 0 });
    expect(receipt.tsc.fileAfter).toBe(0);
    expect(explicitAnyCount("const a = x as any;")).toBe(1);
  });
});

describe("tsc and emit", () => {
  it("parses compiler output and recognises stage codes", () => {
    expect(isStageErrorCode("TS7006")).toBe(true);
    expect(isStageErrorCode("TS7053")).toBe(true);
    expect(isStageErrorCode("TS2339")).toBe(false);
    expect(isStageErrorCode("TS700")).toBe(false);
    const parsed = parseTscOutput(
      "src/a.ts(1,2): error TS7006: Parameter 'x' implicitly has an 'any' type.\r\nsrc/b.ts(3,4): error TS2322: Bad.\n\u001b[96msrc/c.ts\u001b[0m(5,6): error TS7006: Color.\nerror TS5083: Cannot read file.\nnot an error\n",
    );
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({ file: "src/a.ts", line: 1, column: 2, code: "TS7006" });
    expect(parsed[2]).toMatchObject({ file: "src/c.ts", code: "TS7006" });
    expect(parsed[3]).toMatchObject({ file: "(global)", code: "TS5083" });
    const summary = summarizeTsc(parsed, 2);
    expect(summary.stageErrors).toBe(2);
    expect(summary.totalErrors).toBe(4);
    expect(summary.perFileStageErrors).toEqual({ "src/a.ts": 1, "src/c.ts": 1 });
  });

  it("runs tsc against the fixture repo", () => {
    const stage = runTargetTsc(FIXTURE, { flag: true });
    expect(stage.stageErrors).toBe(10);
    expect(Object.keys(stage.perFileStageErrors).sort()).toEqual([
      "src/cheat.ts",
      "src/format.ts",
      "src/money.ts",
      "src/risky.ts",
      "src/runtime-shift.ts",
    ]);
    const baseline = runTargetTsc(FIXTURE, { flag: false });
    expect(baseline.totalErrors).toBe(0);
  });

  it("compares emitted JavaScript and loads compiler options", () => {
    const options = loadCompilerOptions(FIXTURE, "tsconfig.json");
    expect(options.noEmit).toBe(true);
    const before = readFileSync(join(FIXTURE, "src/money.ts"), "utf8");
    const after = readFileSync(join(EXPECTED, "src/money.ts"), "utf8");
    const same = compareEmit(before, after, "src/money.ts", options);
    expect(same.identical).toBe(true);
    expect(same.beforeHash).toBe(same.afterHash);
    const runtime = readFileSync(join(EXPECTED, "src/runtime-shift.ts"), "utf8");
    const shiftBefore = readFileSync(join(FIXTURE, "src/runtime-shift.ts"), "utf8");
    expect(compareEmit(shiftBefore, runtime, "src/runtime-shift.ts", options).identical).toBe(false);
    expect(safeLoadCompilerOptions("/nonexistent", "tsconfig.json")).toBeDefined();
    expect(() => loadCompilerOptions("/nonexistent")).toThrow();
  });
});

describe("commands, heartbeat and config", () => {
  it("splits and runs commands", async () => {
    expect(splitCommand('npm test --silent')).toEqual(["npm", "test", "--silent"]);
    expect(splitCommand('node -e "a b" \'c d\'')).toEqual(["node", "-e", "a b", "c d"]);
    const ok = await runCommandLine("node -e 'console.log(42)'", { cwd: ROOT });
    expect(ok.exitCode).toBe(0);
    expect(ok.stdout.trim()).toBe("42");
    const bad = await runCommandLine("node -e 'process.exit(3)'", { cwd: ROOT });
    expect(bad.exitCode).toBe(3);
    const empty = await runCommandLine("", { cwd: ROOT });
    expect(empty.error).toBe("empty command");
    const missing = await runProcess("definitely-not-a-real-binary-xyz", [], { cwd: ROOT });
    expect(missing.error).toBeDefined();
    const slow = await runProcess(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], { cwd: ROOT, timeoutMs: 100 });
    expect(slow.timedOut).toBe(true);
    if (process.platform === "win32") {
      const binDir = tempDir("ratchet-cmd-");
      const cmdPath = join(binDir, "echo-arg.cmd");
      writeFileSync(cmdPath, "@echo off\r\necho %~1\r\n");
      const cmdRes = await runProcess(cmdPath, ["hello world"], { cwd: ROOT });
      expect(cmdRes.exitCode).toBe(0);
      expect(cmdRes.stdout.trim()).toBe("hello world");
    }
  });

  it("parses heartbeats and finds uncovered gaps", () => {
    expect(heartbeatLine("src/a.ts", "2026-01-01T00:00:00.000Z")).toBe("2026-01-01T00:00:00.000Z alive item=src/a.ts");
    const beats = parseHeartbeats("2026-01-01T00:00:00.000Z alive item=a\n2026-01-01T00:01:00.000Z alive item=a\njunk\n2026-01-01T00:05:00.000Z alive item=b\n");
    expect(beats).toHaveLength(3);
    const gaps = heartbeatGaps(beats, 60, []);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.gapMs).toBe(240_000);
    expect(gaps[0]?.coveredByResume).toBe(false);
    const covered = heartbeatGaps(beats, 60, [Date.parse("2026-01-01T00:04:00.000Z")]);
    expect(covered[0]?.coveredByResume).toBe(true);
    expect(heartbeatGaps(beats, 60, [])[0]?.fromMs).toBe(Date.parse("2026-01-01T00:01:00.000Z"));
    const dir = tempDir();
    appendLine(join(dir, "heartbeat.log"), "2026-01-01T00:00:00.000Z alive item=idle");
    expect(readHeartbeats(dir)).toHaveLength(1);
  });

  it("parses args, .env files and run options", () => {
    const parsed = parseArgs(["run", "--target", "repo", "--max-minutes=30", "--no-sonar-gate", "--run-dir", "out"]);
    expect(parsed.command).toBe("run");
    expect(flagString(parsed.flags, "target")).toBe("repo");
    expect(flagNumber(parsed.flags, "max-minutes", 600)).toBe(30);
    expect(flagNumber(parsed.flags, "missing", 7)).toBe(7);
    expect(flagBool(parsed.flags, "no-sonar-gate")).toBe(true);
    expect(flagBool(parsed.flags, "target")).toBe(false);
    expect(parseArgs([]).command).toBe("help");

    const dir = tempDir();
    writeFileSync(join(dir, ".env"), '\uFEFF# comment\nRATCHET_BOM="ok"\nRATCHET_TEST_X="hello"\nQUOTED=\'v\'\nEMPTY=\nIGNORED\n');
    const env: NodeJS.ProcessEnv = { RATCHET_TEST_X: "keep" };
    loadDotEnvFile(dir, env);
    expect(env.RATCHET_BOM).toBe("ok");
    expect(env.RATCHET_TEST_X).toBe("keep");
    expect(env.QUOTED).toBe("v");
    expect(env.EMPTY).toBeUndefined();

    const flags = {};
    expect(() => runOptionsFromEnv({ flags, env: {}, mode: "real" })).toThrow("No target repository");
    const real = runOptionsFromEnv({
      flags,
      env: {
        RATCHET_TARGET: "/tmp/repo",
        SONAR_TOKEN: "tok",
        SONAR_TARGET_PROJECT_KEY: "k",
        GITHUB_TOKEN: "gh",
        RATCHET_TIRION_ARGS: '--model "x y" --fast',
        DISCORD_WEBHOOK_URL: "https://example.test/hook",
      },
      mode: "real",
    });
    expect(real.sonar.enabled).toBe(true);
    expect(real.tirion.extraArgs).toEqual(["--model", "x y", "--fast"]);
    expect(real.webhookUrl).toBe("https://example.test/hook");
    expect(real.runDir).toBe("runs");
    expect(real.testCommand).toBe("npm test --silent");
    const fixture = runOptionsFromEnv({ flags: { target: "/tmp/f" }, env: {}, mode: "fixture" });
    expect(fixture.sonar.enabled).toBe(false);
    expect(fixture.fixture?.expectedDir).toBe("fixtures/mini-ts-expected");
    expect(fixture.testCommand).toBe("node test/run.ts");
  });
});

describe("ledger", () => {
  const meta: RunMeta = {
    mode: "fixture",
    runId: "r1",
    startedAt: "2026-01-01T00:00:00.000Z",
    target: "/tmp/t",
    targetLabel: "t",
    stage: "noImplicitAny",
    maxMinutes: 10,
    maxTirionCalls: 10,
    maxAttempts: 3,
    heartbeatSeconds: 5,
    sonarGate: false,
    testCommand: "node test/run.ts",
    tsconfig: "tsconfig.json",
    analystModel: "scripted",
    tirionBin: "tirion",
    baseBranch: "main",
    stagingBranch: "night-shift/staging",
  };

  it("appends events, dedupes done keys and tracks item status", () => {
    const dir = tempDir();
    const key = idemKey("a", "court", 1, "base");
    expect(key).toBe(idemKey("a", "court", 1, "base"));
    const first = appendEvent(dir, { runId: "r1", itemId: "a", stage: "court", attempt: 1, status: "done", baseSha: "base" });
    expect(first.idemKey).toBe(key);
    appendEvent(dir, { runId: "r1", itemId: "a", stage: "item", attempt: 1, status: "done" });
    appendLine(join(dir, "ledger.jsonl"), "{torn");
    const events = readEvents(dir);
    expect(events).toHaveLength(2);
    expect(readEvents(join(dir, "missing"))).toEqual([]);
    expect(hasDone(events, key)).toBe(true);
    expect(hasDone(events, "nope")).toBe(false);
    expect(finalStatus(events, "a")).toBe("DONE");
    expect(finalStatus(events, "b")).toBeNull();
    for (const [status, expected] of [
      ["flagged", "FLAGGED"],
      ["needs_human", "NEEDS_HUMAN"],
      ["held_sonar", "HELD_SONAR"],
    ] as const) {
      appendEvent(dir, { runId: "r1", itemId: "b", stage: "item", attempt: 1, status });
      expect(finalStatus(readEvents(dir), "b")).toBe(expected);
    }
    writeMeta(dir, meta);
    expect(readMeta(dir)).toEqual(meta);
    expect(readMeta(join(dir, "nope"))).toBeNull();
    const state: RunState = { projectStageErrors: 3, perFileStageErrors: { "a.ts": 1 } };
    writeState(dir, state);
    expect(readState(dir)).toEqual(state);
    expect(newRunId("noImplicitAny")).toContain("noImplicitAny-");
  });

  it("finds the attempt position to resume or start", () => {
    const dir = tempDir();
    expect(attemptPosition(readEvents(dir), "a")).toEqual({ attempt: 1, inFlight: false });
    appendEvent(dir, { runId: "r1", itemId: "a", stage: "attempt", attempt: 1, status: "start" });
    appendEvent(dir, { runId: "r1", itemId: "a", stage: "analyst", attempt: 1, status: "done" });
    expect(attemptPosition(readEvents(dir), "a")).toEqual({ attempt: 1, inFlight: true });
    appendEvent(dir, { runId: "r1", itemId: "a", stage: "attempt", attempt: 1, status: "failed" });
    expect(attemptPosition(readEvents(dir), "a")).toEqual({ attempt: 2, inFlight: false });
    appendEvent(dir, { runId: "r1", itemId: "a", stage: "attempt", attempt: 2, status: "start" });
    expect(attemptPosition(readEvents(dir), "a")).toEqual({ attempt: 2, inFlight: true });
  });
});

describe("mapper", () => {
  it("builds a leaf-first queue with risk signals from the fixture", () => {
    const summary = runTargetTsc(FIXTURE, { flag: true });
    const result = buildQueue(FIXTURE, summary, "tsconfig.json");
    expect(result.files).toContain("src/money.ts");
    expect(result.items.map((item) => item.file)).toEqual([
      "src/money.ts",
      "src/cheat.ts",
      "src/risky.ts",
      "src/runtime-shift.ts",
      "src/format.ts",
    ]);
    const format = result.items.find((item) => item.file === "src/format.ts");
    expect(format?.depth).toBe(1);
    expect(format?.imports).toEqual(["src/money.ts"]);
    expect(format?.errorLines.length).toBe(format?.stageErrors);
    const risky = result.items.find((item) => item.file === "src/risky.ts");
    expect(risky?.riskSignals).toEqual(["eval()"]);
    expect(listProjectFiles(FIXTURE)).toContain("test/run.ts");
    expect(result.suppressionsInScope).toBe(0);
    expect(result.explicitAnyInScope).toBe(0);
    expect(riskSignalsFor("new Function('x') eval('1') new Proxy({}, {}) Reflect.get(a,b) __proto__ Object.defineProperty(a,'b',{})")).toEqual([
      "eval()",
      "new Function()",
      "Proxy",
      "Reflect",
      "__proto__",
      "Object.defineProperty",
    ]);
    expect(fileImports(FIXTURE, "src/format.ts", new Set(["src/money.ts", "src/format.ts"]))).toEqual(["src/money.ts"]);
    expect(fileImports(FIXTURE, "src/missing.ts", new Set())).toEqual([]);
    expect(toPosix("./a\\b.ts")).toBe("a/b.ts");
    expect(targetExists(FIXTURE)).toBe(true);
    expect(isWithin(FIXTURE, "src/money.ts")).toBe(true);
    expect(isWithin(FIXTURE, "../escape.ts")).toBe(false);
    expect(() => listProjectFiles(FIXTURE, "missing-tsconfig.json")).toThrow("Cannot read");

    const orderRepo = tempDir("ratchet-order-");
    mkdirSync(join(orderRepo, "src"), { recursive: true });
    mkdirSync(join(orderRepo, "test"), { recursive: true });
    writeFileSync(join(orderRepo, "tsconfig.json"), JSON.stringify({ compilerOptions: { noEmit: true }, include: ["src/**/*.ts", "test/**/*.ts"] }));
    writeFileSync(join(orderRepo, "src", "prod.ts"), "export function p(x) { return x; }\n");
    writeFileSync(join(orderRepo, "test", "unit.spec.ts"), "export function t(a, b, c) { return [a, b, c]; }\n");
    const orderSummary = runTargetTsc(orderRepo, { flag: true });
    const ordered = buildQueue(orderRepo, orderSummary, "tsconfig.json");
    expect(ordered.items.map((item) => item.file)).toEqual(["src/prod.ts", "test/unit.spec.ts"]);
  });
});

describe("analyst", () => {
  const item: QueueItem = {
    id: "src/a.ts",
    file: "src/a.ts",
    stageErrors: 2,
    depth: 0,
    imports: [],
    errorLines: ["L1: TS7006 Parameter 'x' implicitly has an 'any' type.", "L2: TS7006 Parameter 'y' implicitly has an 'any' type."],
    riskSignals: [],
    isTestFile: false,
  };

  it("builds prompts and scripted decisions", () => {
    const prompt = buildAnalystPrompt(item, 2, ["cheat: as any at line 4"], "export function f(x) {\n  return x;\n}\n", {
      memory: ["[semantic] src/dep.ts: export interface Dep { id: string }"],
      sonarIssues: ["typescript:S123 L2: Keep clean"],
    });
    expect(prompt).toContain("OMEGA MEMORY (from earlier files in this run):");
    expect(prompt).toContain("OPEN SONARQUBE ISSUES ON THIS FILE:");
    expect(prompt).toContain("FILE CONTENT (first 4 of 4 lines");
    expect(prompt).toContain("   1| export function f(x) {");
    expect(buildAnalystPrompt(item, 1, [])).not.toContain("FILE CONTENT");
    const longSource = Array.from({ length: 90 }, (_, i) => `const line${i + 1} = ${i + 1};${i === 0 ? "x".repeat(250) : ""}`).join("\n");
    const longPrompt = buildAnalystPrompt(item, 1, [], longSource);
    expect(longPrompt).toContain("FILE CONTENT (first 80 of 90 lines");
    expect(longPrompt).toContain("... 10 more lines not shown");
    expect(longPrompt).toContain("…");
    expect(prompt).toContain("ITEM: src/a.ts");
    expect(prompt).toContain("ATTEMPT: 2");
    expect(prompt).toContain("PREVIOUS ATTEMPT WAS REJECTED");
    expect(prompt).toContain("cheat: as any at line 4");
    expect(prompt).toContain("TEST FILE: no");
    const bigItem: QueueItem = { ...item, stageErrors: 50, errorLines: Array.from({ length: 50 }, (_, i) => `L${i + 1}: TS7006 x`) };
    expect(buildAnalystPrompt(bigItem, 1, [])).toContain("more");

    const proceed = scriptedAnalyst(item);
    expect(proceed.verdict).toBe("PROCEED");
    expect(proceed.risk).toBe("LOW");
    expect(scriptedAnalyst({ ...item, stageErrors: 20 }).risk).toBe("MEDIUM");
    const risky = scriptedAnalyst({ ...item, riskSignals: ["eval()"] });
    expect(risky.verdict).toBe("NEEDS_HUMAN");
    expect(risky.risk).toBe("HIGH");
    const fromPrompt = scriptedAnalystFromPrompt(prompt);
    expect(fromPrompt.verdict).toBe("PROCEED");
    expect(scriptedAnalystFromPrompt("ITEM: x\nRISK SIGNALS: eval()\nTYPESCRIPT ERRORS (1):\n- L1: TS7006 y\n").verdict).toBe(
      "NEEDS_HUMAN",
    );
  });

  it("parses model replies and enforces the safety rule", () => {
    const fallback = scriptedAnalyst(item);
    const good = '{"plan":"Add number types","risk":"LOW","verdict":"PROCEED","reasons":[]}';
    expect(parseAnalystReply(good, fallback, "live")).toMatchObject({ verdict: "PROCEED", source: "live" });
    expect(parseAnalystReply("prefix " + good + " suffix", fallback, "live").plan).toBe("Add number types");
    expect(parseAnalystReply("not json", fallback, "live")).toEqual(fallback);
    expect(parseAnalystReply('{"plan":"","risk":"LOW","verdict":"PROCEED"}', fallback, "live")).toEqual(fallback);
    expect(parseAnalystReply('{"plan":"x","risk":"WEIRD","verdict":"PROCEED"}', fallback, "live")).toEqual(fallback);
    expect(parseAnalystReply('{"plan":"x","risk":"LOW","verdict":"MAYBE"}', fallback, "live")).toEqual(fallback);
    const highFallback = scriptedAnalyst({ ...item, riskSignals: ["eval()"] });
    const unsafe = '{"plan":"just do it","risk":"LOW","verdict":"PROCEED","reasons":[]}';
    expect(parseAnalystReply(unsafe, highFallback, "live")).toEqual(highFallback);
    expect(parseAnalystReply('{"plan":"x","risk":"HIGH","verdict":"NEEDS_HUMAN","reasons":["eval",5]}', highFallback, "live")).toMatchObject({
      verdict: "NEEDS_HUMAN",
      reasons: ["eval"],
    });
    expect(isLiveAnalystConfigured({ OMEGA_LIVE_MODEL: "openai-compatible:gpt" })).toBe(true);
    expect(isLiveAnalystConfigured({})).toBe(false);
    expect(analystModelSpec({ id: "m" })).toMatchObject({ id: "ratchet-analyst", model: "m", tools: [] });
    expect(createAnalystModel().id).toBe("scripted-analyst");
  });
});

describe("typist", () => {
  const item: QueueItem = {
    id: "src/money.ts",
    file: "src/money.ts",
    stageErrors: 1,
    depth: 0,
    imports: [],
    errorLines: ["L1: TS7006 x"],
    riskSignals: [],
    isTestFile: false,
  };
  const analysis = { plan: "Add number types", risk: "LOW" as const, verdict: "PROCEED" as const, reasons: [], source: "scripted" as const };

  it("builds prompts and tirion arguments", () => {
    const prompt = buildTypistPrompt({ item, worktree: "/repo", analysis, attempt: 1, retryReasons: [] });
    expect(prompt).toContain("Edit exactly this file: src/money.ts");
    expect(prompt).toContain("Add number types");
    expect(prompt).toContain("Forbidden in your change");
    expect(prompt).not.toContain("previous attempt was REJECTED");
    const retry = buildTypistPrompt({
      item,
      worktree: "/repo",
      analysis,
      attempt: 2,
      retryReasons: ["cheat: type any at line 1"],
      memoryHints: ["[semantic] src/dep.ts: export type Money = number"],
      sonarHints: ["typescript:S4323 L1: Use a type alias"],
    });
    expect(retry).toContain("previous attempt was REJECTED");
    expect(retry).toContain("Project context from Omega Memory");
    expect(retry).toContain("Existing SonarQube issues on this file");
    expect(tirionArgs("/w", "/p.md", ["--model", "x"])).toEqual([
      "--cd",
      "/w",
      "--prompt",
      "@/p.md",
      "--mode",
      "build",
      "--access",
      "workspace",
      "--prompt-permission-mode",
      "allow-and-record",
      "--format",
      "result-json",
      "--ephemeral",
      "--model",
      "x",
    ]);
  });

  it("copies the scripted fixture edit", async () => {
    const dir = tempDir();
    cpFixture(join(dir, "src", "money.ts"));
    const result = await runFixtureTypist({ worktree: dir, file: "src/money.ts", expectedDir: EXPECTED });
    expect(result.changed).toBe(true);
    expect(readFileSync(join(dir, "src/money.ts"), "utf8")).toBe(readFileSync(join(EXPECTED, "src/money.ts"), "utf8"));
    const missing = await runFixtureTypist({ worktree: dir, file: "src/none.ts", expectedDir: EXPECTED });
    expect(missing.changed).toBe(false);
    expect(missing.note).toContain("no scripted edit");
  });

  it("runs a fake tirion binary and reports results", async () => {
    const { dir } = gitRepo();
    const binDir = tempDir("ratchet-bin-");
    const goodBin = join(binDir, "fake-tirion.mjs");
    writeFileSync(
      goodBin,
      `#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const cd = args[args.indexOf("--cd") + 1];
const promptFlag = args[args.indexOf("--prompt") + 1];
if (!promptFlag.startsWith("@")) process.exit(9);
writeFileSync(join(cd, "src", "b.ts"), "export const b: number = 1;\\n");
console.log("edited");
`,
    );
    chmodSync(goodBin, 0o755);
    const runDir = tempDir("ratchet-run-");
    const result = await runTirionTypist({
      worktree: dir,
      file: "src/b.ts",
      prompt: "fix types",
      runDir,
      attempt: 1,
      timeoutMs: 10_000,
      tirionBin: goodBin,
    });
    expect(result.changed).toBe(true);
    expect(result.provider).toBe("tirion");
    expect(result.note).toBeUndefined();
    expect(existsSync(join(runDir, "prompts", "src-b-ts-a1.md"))).toBe(true);
    expect(existsSync(join(runDir, "tirion", "src-b-ts-a1.stdout.log"))).toBe(true);

    const failBin = join(binDir, "fail-tirion.mjs");
    writeFileSync(failBin, "#!/usr/bin/env node\nconsole.error('boom');\nprocess.exit(2);\n");
    chmodSync(failBin, 0o755);
    const failed = await runTirionTypist({ worktree: dir, file: "src/b.ts", prompt: "p", runDir, attempt: 2, timeoutMs: 10_000, tirionBin: failBin });
    expect(failed.changed).toBe(false);
    expect(failed.note).toBe("tirion exited 2");

    const headBin = join(binDir, "head-tirion.mjs");
    writeFileSync(
      headBin,
      `#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const cd = args[args.indexOf("--cd") + 1];
execFileSync("git", ["-C", cd, "-c", "user.name=T", "-c", "user.email=t@e.com", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "sneaky"]);
writeFileSync(join(cd, "src", "b.ts"), "export const b: string = 'x';\\n");
`,
    );
    chmodSync(headBin, 0o755);
    const sneaky = await runTirionTypist({ worktree: dir, file: "src/b.ts", prompt: "p", runDir, attempt: 3, timeoutMs: 10_000, tirionBin: headBin });
    expect(sneaky.changed).toBe(true);
    expect(sneaky.note).toContain("changed git HEAD");

    const slowBin = join(binDir, "slow-tirion.mjs");
    writeFileSync(slowBin, "#!/usr/bin/env node\nsetTimeout(() => {}, 5000);\n");
    chmodSync(slowBin, 0o755);
    const timedOut = await runTirionTypist({ worktree: dir, file: "src/b.ts", prompt: "p", runDir, attempt: 4, timeoutMs: 100, tirionBin: slowBin });
    expect(timedOut.timedOut).toBe(true);
    expect(timedOut.note).toContain("timed out");

    const absent = await runTirionTypist({ worktree: dir, file: "src/b.ts", prompt: "p", runDir, attempt: 5, timeoutMs: 1000, tirionBin: "/nonexistent/tirion" });
    expect(absent.note).toContain("could not start");
  });
});

function cpFixture(dest: string): void {
  mkdirSync(join(dest, ".."), { recursive: true });
  writeFileSync(dest, readFileSync(join(FIXTURE, "src", "money.ts")));
}

describe("sonar", () => {
  const ok: HttpJson = async () => ({
    status: 200,
    data: {
      projectStatus: {
        status: "OK",
        conditions: [{ metricKey: "new_coverage", status: "OK", actualValue: "82.0", errorThreshold: "80" }],
      },
    },
  });

  it("reads project status and issues", async () => {
    const status = await sonarProjectStatus({ hostUrl: "https://sonar.test", token: "t", projectKey: "p", pullRequest: 7 }, ok);
    expect(status.status).toBe("OK");
    expect(status.conditions[0]?.metricKey).toBe("new_coverage");
    const failing: HttpJson = async () => ({
      status: 200,
      data: { projectStatus: { status: "ERROR", conditions: [{ metricKey: "new_coverage", status: "ERROR", actualValue: "50.0", errorThreshold: "80" }] } },
    });
    const err = await sonarProjectStatus({ hostUrl: "https://sonar.test/", token: "t", projectKey: "p" }, failing);
    expect(err.status).toBe("ERROR");
    expect(describeFailedConditions(err.conditions)).toEqual(["sonar: new_coverage = 50.0 (needs 80)"]);
    expect((await sonarProjectStatus({ hostUrl: "https://x", token: "t", projectKey: "p" }, async () => ({ status: 401, data: null }))).status).toBe("UNREACHABLE");
    expect(
      (await sonarProjectStatus({ hostUrl: "https://x", token: "t", projectKey: "p" }, async () => { throw new Error("net"); })).status,
    ).toBe("UNREACHABLE");
    expect((await sonarProjectStatus({ hostUrl: "https://x", token: "t", projectKey: "p" }, async () => ({ status: 200, data: { projectStatus: { status: "WARN" } } }))).status).toBe("WARN");

    const issuesHttp: HttpJson = async () => ({
      status: 200,
      data: { issues: [{ rule: "ts:S123", message: "Refactor this", component: "p:src/a.ts", line: 4, severity: "MAJOR" }, {}] },
    });
    const issues = await sonarPullRequestIssues({ hostUrl: "https://x", token: "t", projectKey: "p", pullRequest: 3 }, issuesHttp);
    expect(issues[0]).toEqual({ rule: "ts:S123", message: "Refactor this", component: "p:src/a.ts", line: 4, severity: "MAJOR" });
    expect(issues[1]).toMatchObject({ rule: "unknown", line: 0, severity: "INFO" });
    expect(await sonarPullRequestIssues({ hostUrl: "https://x", token: "t", projectKey: "p" }, issuesHttp)).toEqual([]);
    expect(await sonarPullRequestIssues({ hostUrl: "https://x", token: "t", projectKey: "p", pullRequest: 3 }, async () => ({ status: 500, data: null }))).toEqual([]);
    expect(await sonarPullRequestIssues({ hostUrl: "https://x", token: "t", projectKey: "p", pullRequest: 3 }, async () => { throw new Error("x"); })).toEqual([]);
  });

  it("polls until a gate decision or timeout", async () => {
    let calls = 0;
    const sequence: HttpJson = async () => {
      calls += 1;
      return calls < 3
        ? { status: 200, data: { projectStatus: { status: "NONE", conditions: [] } } }
        : { status: 200, data: { projectStatus: { status: "OK", conditions: [] } } };
    };
    let clock = 0;
    const polls: string[] = [];
    const result = await waitForPullRequestGate({
      hostUrl: "https://x",
      token: "t",
      projectKey: "p",
      pullRequest: 5,
      timeoutMs: 1000,
      pollMs: 100,
      http: sequence,
      sleep: async () => { clock += 100; },
      now: () => clock,
      onPoll: (status) => polls.push(status),
    });
    expect(result.status).toBe("OK");
    expect(result.polls).toBe(3);
    expect(polls).toEqual(["NONE", "NONE", "OK"]);

    let ticks = 0;
    const timeout = await waitForPullRequestGate({
      hostUrl: "https://x",
      token: "t",
      projectKey: "p",
      pullRequest: 5,
      timeoutMs: 200,
      pollMs: 100,
      http: async () => ({ status: 200, data: { projectStatus: { status: "NONE" } } }),
      sleep: async () => { ticks += 100; },
      now: () => ticks,
    });
    expect(timeout.status).toBe("TIMEOUT");
    expect(timeout.polls).toBe(3);

    const unreachable = await waitForPullRequestGate({
      hostUrl: "https://x",
      token: "t",
      projectKey: "p",
      pullRequest: 5,
      timeoutMs: 0,
      pollMs: 1,
      http: async () => ({ status: 503, data: null }),
      sleep: async () => {},
    });
    expect(unreachable.status).toBe("UNREACHABLE");

    // Stale previousAnalysisKey guard: waits past old cached OK until a new analysis key arrives.
    let stalePolls = 0;
    let staleClock = 0;
    const staleHttp: HttpJson = async (url) => {
      if (url.includes("/api/project_pull_requests/list")) {
        stalePolls += 1;
        return {
          status: 200,
          data: {
            pullRequests: [
              {
                key: "5",
                analysisDate: "2026-12-22T00:00:00Z",
                commit: { sha: stalePolls < 3 ? "sha1" : "sha2" },
              },
            ],
          },
        };
      }
      if (url.includes("/api/qualitygates/project_status")) {
        return { status: 200, data: { projectStatus: { status: "OK", conditions: [] } } };
      }
      return { status: 200, data: { issues: [{ rule: "ts:S1", message: "Note", component: "p:src/a.ts", line: 2, severity: "MINOR" }] } };
    };
    const stalePolled: string[] = [];
    const freshGate = await waitForPullRequestGate({
      hostUrl: "https://x",
      token: "t",
      projectKey: "p",
      pullRequest: 5,
      previousAnalysisKey: "2026-12-22T00:00:00Z|sha1",
      timeoutMs: 1000,
      pollMs: 50,
      http: staleHttp,
      sleep: async () => { staleClock += 50; },
      now: () => staleClock,
      onPoll: (s) => stalePolled.push(s),
    });
    expect(freshGate.status).toBe("OK");
    expect(freshGate.analysisKey).toBe("2026-12-22T00:00:00Z|sha2");
    expect(freshGate.polls).toBe(3);
    expect(stalePolled).toEqual(["NONE", "NONE", "OK"]);
    expect((await sonarLatestPrAnalysis({ hostUrl: "https://x", token: "t", projectKey: "p", pullRequest: 5 }, staleHttp)).key).toBe("2026-12-22T00:00:00Z|sha2");

    // Expected-revision guard: a cached OK for an older commit does not pass the gate.
    let revPolls = 0;
    let revClock = 0;
    const revHttp: HttpJson = async (url) => {
      if (url.includes("/api/project_pull_requests/list")) {
        revPolls += 1;
        return {
          status: 200,
          data: {
            pullRequests: [
              {
                key: "5",
                analysisDate: "2026-12-22T00:01:00Z",
                commit: { sha: revPolls < 2 ? "oldsha" : "newsha" },
              },
            ],
          },
        };
      }
      return { status: 200, data: { projectStatus: { status: "OK", conditions: [] } } };
    };
    const revGate = await waitForPullRequestGate({
      hostUrl: "https://x",
      token: "t",
      projectKey: "p",
      pullRequest: 5,
      expectedRevision: "newsha",
      timeoutMs: 1000,
      pollMs: 50,
      http: revHttp,
      sleep: async () => { revClock += 50; },
      now: () => revClock,
    });
    expect(revGate.status).toBe("OK");
    expect(revGate.polls).toBe(2);
    expect(revGate.analysisKey).toBe("2026-12-22T00:01:00Z|newsha");
    expect(await sonarFileIssues({ hostUrl: "https://x", token: "t", projectKey: "p", file: "src/a.ts" }, staleHttp)).toHaveLength(1);
    expect(await sonarFileIssues({ hostUrl: "https://x", token: "", projectKey: "p", file: "src/a.ts" }, staleHttp)).toEqual([]);
  });

  it("fetches JSON through fetch", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response('{"a":1}', { status: 200 })) as typeof fetch;
    try {
      expect(await fetchJson("https://example.test", { method: "GET", headers: {} })).toEqual({ status: 200, data: { a: 1 } });
      globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
      expect(await fetchJson("https://example.test", { method: "GET", headers: {} })).toEqual({ status: 204, data: null });
      globalThis.fetch = (async () => new Response("plain", { status: 200 })) as typeof fetch;
      expect(await fetchJson("https://example.test", { method: "POST", headers: {}, body: "{}" })).toEqual({ status: 200, data: "plain" });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("git", () => {
  it("parses GitHub remotes", () => {
    expect(parseGitHubRepo("https://github.com/ketarora/swagger.git")).toEqual({ owner: "ketarora", repo: "swagger" });
    expect(parseGitHubRepo("git@github.com:ketarora/ratchet.git")).toEqual({ owner: "ketarora", repo: "ratchet" });
    expect(parseGitHubRepo("https://example.com/a/b")).toBeNull();
  });

  it("commits one file with trailers and never touches main", () => {
    const { dir: repo, head } = gitRepo();
    expect(remoteUrl(repo)).toBeNull();
    expect(currentBranch(repo)).toBe("main");
    git(repo, ["checkout", "-q", "-b", "night-shift/staging"]);
    writeFileSync(join(repo, "src", "b.ts"), "export const b: number = 1;\n");
    const message = commitMessage("src/b.ts", "rcpt-1", "add explicit types in src/b.ts (1 -> 0 noImplicitAny errors)");
    expect(message).toContain("Ratchet-Item: src/b.ts");
    expect(message).toContain("Ratchet-Receipt: rcpt-1");
    const committed = commitFile(repo, "src/b.ts", message);
    expect(committed.committed).toBe(true);
    expect(hasCommitForItem(repo, "night-shift/staging", "src/b.ts")).toBe(true);
    expect(hasCommitForItem(repo, "main", "src/b.ts")).toBe(false);
    expect(hasCommitForItem(repo, "night-shift/staging", "src/other.ts")).toBe(false);
    const again = commitFile(repo, "src/b.ts", message);
    expect(again.committed).toBe(false);
    expect(completedCount(repo, head)).toBe(1);
    expect(changedFiles(repo)).toEqual([]);
    writeFileSync(join(repo, "src", "b.ts"), "export const b: string = 'x';\n");
    expect(changedFiles(repo)).toEqual(["src/b.ts"]);
    expect(workingDiff(repo, "src/b.ts")).toContain("+export const b: string");
    expect(diffAgainst(repo, head)).toContain("src/b.ts");
    expect(readFileAt(repo, head, "src/b.ts")).toBe("export const b = 1;\n");
    expect(readFileAt(repo, head, "src/missing.ts")).toBe("");
    expect(changedFilesVs(repo, head)).toEqual(["src/b.ts"]);
    writeFileSync(join(repo, "new.txt"), "new\n");
    expect(changedFilesVs(repo, head)).toEqual(["new.txt", "src/b.ts"]);
    resetHard(repo, head);
    expect(currentHead(repo)).toBe(head);
    expect(changedFiles(repo)).toEqual(["new.txt"]);
    expect(git(repo, ["status"], { allowFail: true }).status).toBe(0);
    expect(() => git(repo, ["not-a-command"])).toThrow("git not-a-command failed");
  });

  it("pushes a branch to a local bare remote, including forced updates", () => {
    const bare = tempDir("ratchet-bare-");
    git(bare, ["init", "-q", "--bare"]);
    const { dir: repo, head } = gitRepo();
    git(repo, ["remote", "add", "origin", bare]);
    expect(remoteUrl(repo)).toBe(bare);
    git(repo, ["checkout", "-q", "-b", "night-shift/staging"]);
    writeFileSync(join(repo, "a.txt"), "two\n");
    commitFile(repo, "a.txt", "ratchet: a");
    expect(pushBranch(repo, "night-shift/staging").status).toBe(0);
    writeFileSync(join(repo, "a.txt"), "three\n");
    resetHard(repo, head);
    writeFileSync(join(repo, "a.txt"), "diverged\n");
    commitFile(repo, "a.txt", "ratchet: diverged");
    expect(() => pushBranch(repo, "night-shift/staging")).toThrow("failed");
    expect(git(bare, ["log", "--format=%s", "night-shift/staging"]).stdout).toContain("ratchet: a");
    const pushed = git(repo, ["push", "-q", "--force", "origin", "night-shift/staging"], { allowFail: true });
    expect(pushed.status).toBe(0);
  });

  it("finds or creates a pull request and keeps its body fresh", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const http: HttpJson = async (url, request) => {
      calls.push({ url, method: request.method, ...(request.body !== undefined ? { body: request.body } : {}) });
      if (request.method === "GET") return { status: 200, data: [] };
      return { status: 201, data: { number: 12, html_url: "https://github.com/o/r/pull/12" } };
    };
    const created = await ensurePullRequest({
      token: "t",
      owner: "o",
      repo: "r",
      head: "night-shift/staging",
      base: "main",
      title: "Ratchet",
      body: "body v1",
      http,
    });
    expect(created).toEqual({ number: 12, htmlUrl: "https://github.com/o/r/pull/12", created: true });
    expect(calls[0]?.url).toContain("state=open&head=o%3Anight-shift%2Fstaging&base=main");

    const existingCalls: string[] = [];
    const existingHttp: HttpJson = async (_url, request) => {
      existingCalls.push(request.method);
      if (request.method === "GET") {
        return { status: 200, data: [{ number: 7, html_url: "https://github.com/o/r/pull/7", body: "old" }] };
      }
      return { status: 200, data: {} };
    };
    const updated = await ensurePullRequest({
      token: "t",
      owner: "o",
      repo: "r",
      head: "night-shift/staging",
      base: "main",
      title: "Ratchet",
      body: "new body",
      http: existingHttp,
    });
    expect(updated).toEqual({ number: 7, htmlUrl: "https://github.com/o/r/pull/7", created: false });
    expect(existingCalls).toEqual(["GET", "PATCH"]);
    const same = await ensurePullRequest({
      token: "t",
      owner: "o",
      repo: "r",
      head: "h",
      base: "main",
      title: "t",
      body: "old",
      http: existingHttp,
    });
    expect(same.created).toBe(false);
    await expect(
      ensurePullRequest({ token: "t", owner: "o", repo: "r", head: "h", base: "main", title: "t", body: "b", http: async () => ({ status: 500, data: null }) }),
    ).rejects.toThrow("lookup failed");
    await expect(
      ensurePullRequest({
        token: "t",
        owner: "o",
        repo: "r",
        head: "h",
        base: "main",
        title: "t",
        body: "b",
        http: async (_url, request) => (request.method === "GET" ? { status: 200, data: [] } : { status: 422, data: null }),
      }),
    ).rejects.toThrow("creation failed");
  });
});

function completedCount(repo: string, ref: string): number {
  return Number(git(repo, ["rev-list", "--count", `${ref}..HEAD`]).stdout.trim());
}

describe("omega memory, sdk tracing and interactive dossier", () => {
  it("extracts signatures, persists Omega Memory, records SDK traces and builds the dossier", async () => {
    const dir = tempDir("ratchet-omega-mem-");
    const sigs = extractExportedSignatures(
      "export interface Config {\n  port: number;\n}\nexport function boot(c: Config): void {\n  console.log(c);\n}\nconst internal = 1;\n",
      "src/boot.ts",
    );
    expect(sigs).toEqual(["export interface Config", "export function boot(c: Config): void"]);
    expect(extractExportedSignatures("", "empty.ts")).toEqual([]);

    const store = createRunMemoryStore(dir);
    await rememberAcceptedChange(store, "run-1", "src/boot.ts", sigs, 4, 0);
    await rememberLesson(store, "run-1", "src/bad.ts", "REJECT", ["cheat: as any at line 2"]);
    const recalled = await recallContextHints(store, "run-1", {
      id: "src/app.ts",
      file: "src/app.ts",
      stageErrors: 2,
      depth: 1,
      imports: ["src/boot.ts"],
      errorLines: [],
      riskSignals: [],
      isTestFile: false,
    });
    expect(recalled.some((line) => line.includes("src/boot.ts"))).toBe(true);
    const summary = await readMemorySummary(dir);
    expect(summary.total).toBe(2);
    expect(summary.semantic).toBe(1);
    expect(summary.episodic).toBe(1);
    expect(existsSync(join(dir, "omega-memory.json.key"))).toBe(false);

    const stopSink = installRunTraceSink(dir);
    try {
      const val = await traced(async () => 7, { name: "demo.span", kind: "tool" })();
      expect(val).toBe(7);
    } finally {
      stopSink();
    }
    const traces = readTraceSummary(dir);
    expect(traces.spanCount).toBeGreaterThanOrEqual(1);

    const view = {
      real: true,
      targetLabel: "swagger",
      stage: "noImplicitAny",
      startedAt: "2026-12-22T18:00:00Z",
      durationMs: 21_600_000,
      queued: 5,
      accepted: 2,
      flagged: 1,
      needsHuman: 1,
      heldSonar: 1,
      pending: 0,
      initialStageErrors: 223,
      finalStageErrors: 180,
      closedErrors: 43,
      tirionCalls: 8,
      attempts: 7,
      resumes: 1,
      cheatCount: 2,
      topCheatComment: "Two lies stacked do not make a truth.",
      prUrl: "https://github.com/ketarora/swagger/pull/1",
      stopReason: "queue_exhausted",
      analystModel: "openai:gpt-4o-mini",
      receivedSonarOk: true,
      tirionBin: "tirion",
      receiptCount: 2,
      cheats: [{ file: "src/bad.ts", attempt: 1, pattern: "as any", line: 2, text: "x as any", comment: "Two lies stacked do not make a truth." }],
      incidents: ["resumed src/boot.ts"],
      needsYou: [{ kind: "pr" as const, text: "Review PR #1" }],
      acceptedProofs: [{ file: "src/boot.ts", before: 4, after: 0, emitIdentical: true, receiptId: "abc123", gate: "OK" }],
      heartbeats: [{ ts: "2026-12-22T18:00:00Z", ms: Date.parse("2026-12-22T18:00:00Z"), text: "alive" }],
      heartbeatGaps: [],
      resumeTimesMs: [Date.parse("2026-12-22T20:00:00Z")],
      byFile: [{ file: "src/boot.ts", status: "DONE", errorsBefore: 4, errorsAfter: 0 }],
    };
    const voice = buildVoiceScript(view, summary);
    expect(voice).toContain("Real night shift complete");
    expect(voice).toContain("1 crash resume");
    expect(voice).toContain("Omega Memory recorded 1 type signatures");
    const panels = buildComicPanels(view, summary);
    expect(panels).toHaveLength(4);
    expect(panels[1]?.badge).toContain("CRASH SURVIVED");
    const cheatPanels = buildComicPanels({ ...view, resumes: 0 }, summary);
    expect(cheatPanels[1]?.badge).toContain("NIGHT COURT");
    const cleanPanels = buildComicPanels({ ...view, resumes: 0, cheatCount: 0 }, summary);
    expect(cleanPanels[1]?.badge).toContain("NIGHT WATCH");

    const statusByFile = new Map<string, string>([["src/boot.ts", "DONE"]]);
    const nodes = buildDossierNodes(
      [
        {
          id: "src/boot.ts",
          file: "src/boot.ts",
          stageErrors: 4,
          depth: 0,
          imports: [],
          errorLines: [],
          riskSignals: [],
          isTestFile: false,
        },
      ],
      statusByFile,
      [],
    );
    const rendered = renderInteractiveDossierSections(view, nodes, summary, traces);
    expect(rendered.body).toContain("Play Voice Briefing");
    expect(rendered.body).toContain("Depth 0 (Leaves)");
    expect(rendered.body).toContain("Night Shift Chronicle");
    expect(rendered.body).toContain("theme-toggle");
    expect(rendered.body).toContain("dag-search");
    expect(rendered.body).toContain("gauge-svg");
    expect(rendered.body).toContain("hb-svg");
    expect(rendered.body).toContain("cheat-card");
    expect(rendered.script).toContain("speechSynthesis");
    expect(rendered.script).toContain("drawEdges");
  });
});
