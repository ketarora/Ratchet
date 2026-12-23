import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
} from "@future-agi/omega-core";
import type ts from "typescript";
import { analystModelSpec, createAnalystModel, parseAnalystReply, scriptedAnalyst } from "./analyst";
import { runCommandLine } from "./commands";
import { buildReceipt, cyclomaticComplexity, explicitAnyCount, judgeChange } from "./court";
import { compareEmit } from "./emit";
import {
  changedFilesVs,
  commitFile,
  commitMessage,
  currentHead,
  diffAgainst,
  ensurePullRequest,
  hasCommitForItem,
  parseGitHubRepo,
  pushBranch,
  readFileAt,
  remoteUrl,
  resetHard,
  workingDiff,
} from "./git";
import { appendEvent, hasDone, idemKey, readEvents } from "./ledger";
import { describeFailedConditions, sonarLatestPrAnalysis, sonarPullRequestIssues, waitForPullRequestGate } from "./sonar";
import { traced } from "./memory";
import { runTargetTsc } from "./tsc";
import type {
  AnalystResult,
  AttemptMetrics,
  CheatFinding,
  CourtVerdict,
  FinalStatus,
  LedgerEvent,
  LedgerStage,
  QueueItem,
  Receipt,
  RunMeta,
  SonarStatus,
} from "./types";
import { buildTypistPrompt, runFixtureTypist, runTirionTypist, type TypistResult } from "./typist";
import { atomicWrite, nowIso, readJson, readText, slug, truncate, writeJson } from "./util";

export interface AttemptContext {
  runDir: string;
  meta: RunMeta;
  item: QueueItem;
  attempt: number;
  baseSha: string;
  retryReasons: string[];
  metricsBefore: AttemptMetrics;
  emitOptions: ts.CompilerOptions;
  baselineTestsPassed: boolean;
  testTimeoutMs: number;
  tirion: { bin: string; timeoutMs: number; extraArgs: string[] };
  sonar: {
    enabled: boolean;
    hostUrl: string;
    token: string;
    projectKey: string;
    timeoutMs: number;
    pollMs: number;
  };
  githubToken: string;
  fixture?: { expectedDir: string; slowMs: number };
  modelSource: "scripted" | "live";
  memoryHints?: string[];
  sonarHints?: string[];
  buildPrBody: () => string;
  log: (line: string) => void;
}

export interface AttemptInput {
  itemId: string;
  attempt: number;
  baseSha: string;
  analystPrompt: string;
}

export interface SavedCheckpoint {
  workflowRunId: string;
  checkpoint: unknown;
}

export interface AttemptOutcome {
  status: string;
  outcome: FinalStatus | "REJECT";
  reasons: string[];
  receiptId?: string;
  pr?: number;
  url?: string;
}

export interface CourtResult {
  verdict: CourtVerdict | "NEEDS_HUMAN";
  reasons: string[];
  cheat: CheatFinding[];
  receiptId: string;
}

export interface GateResult {
  outcome: FinalStatus | "REJECT";
  reasons: string[];
  receiptId?: string;
  sonar?: SonarStatus;
  pr?: number;
  url?: string;
}

export function itemDir(runDir: string, itemId: string): string {
  return join(runDir, "items", slug(itemId));
}

export function attemptDir(runDir: string, itemId: string, attempt: number): string {
  return join(itemDir(runDir, itemId), `a${attempt}`);
}

export function receiptPath(runDir: string, itemId: string, attempt: number): string {
  return join(runDir, "receipts", `${slug(itemId)}-a${attempt}.json`);
}

export function parseTestTotal(output: string): number {
  const vitest = /Tests\s+(\d+)\s+passed/.exec(output);
  if (vitest !== null) return Number(vitest[1]);
  const nodeTest = /# pass (\d+)/.exec(output);
  if (nodeTest !== null) return Number(nodeTest[1]);
  return 0;
}

/**
 * Build the per-attempt Omega workflow:
 * Analyst (agent step) -> Typist (Tirion) -> Court (proofs) -> Gate (SonarQube PR gate) -> final.
 * Every tool writes its result to disk, so a resumed run never repeats finished steps.
 */
export function createAttemptPipeline(ctx: AttemptContext): {
  run: (input: AttemptInput) => Promise<AttemptOutcome>;
  resume: (input: AttemptInput, saved: SavedCheckpoint) => Promise<AttemptOutcome>;
} {
  const { runDir, meta, item, attempt, baseSha } = ctx;
  const target = meta.target;
  const dir = attemptDir(runDir, item.id, attempt);
  const analysisPath = join(dir, "analysis.json");
  const typistPath = join(dir, "typist.json");
  const courtPath = join(dir, "court.json");
  const gatePath = join(dir, "gate.json");
  const checkpointPath = join(dir, "checkpoint.json");
  const ledgerBase = { runId: meta.runId, baseSha };

  /** Append a stage event. A `done` event is never written twice for the same idempotency key. */
  const record = (
    stage: LedgerStage,
    status: LedgerEvent["status"],
    note: string,
    data?: Record<string, unknown>,
  ): void => {
    if (status === "done" && hasDone(readEvents(runDir), idemKey(item.id, stage, attempt, baseSha))) return;
    appendEvent(runDir, {
      ...ledgerBase,
      itemId: item.id,
      stage,
      attempt,
      status,
      note,
      ...(data !== undefined ? { data } : {}),
    });
  };

  const typistTool = tool({
    name: "typist",
    description: "Run Tirion headlessly on the one target file (or the scripted fixture stand-in in demo mode).",
    inputSchema: { itemId: "string", attempt: "number", analysis: "string" },
    execute: traced(
      async (raw: Record<string, unknown>) => {
        const analysisText = String(raw.analysis ?? "");
        const fallback = scriptedAnalyst(item, ctx.retryReasons);
        const analysis = parseAnalystReply(analysisText, fallback, ctx.modelSource);
        writeJson(analysisPath, analysis);
        record("analyst", "done", `${analysis.source}:${analysis.verdict}:${analysis.risk}`);
        if (analysis.verdict === "NEEDS_HUMAN") {
          const skipped: TypistResult = {
            provider: ctx.fixture !== undefined ? "fixture" : "tirion",
            exitCode: null,
            durationMs: 0,
            changed: false,
            timedOut: false,
            note: "analyst needs human",
          };
          writeJson(typistPath, skipped);
          record("typist", "skipped", "analyst needs human");
          return { ok: true, skipped: true, changed: false, note: "analyst needs human" } as never;
        }
        const prompt = buildTypistPrompt({
          item,
          worktree: target,
          analysis,
          attempt,
          retryReasons: ctx.retryReasons,
          ...(ctx.memoryHints !== undefined ? { memoryHints: ctx.memoryHints } : {}),
          ...(ctx.sonarHints !== undefined ? { sonarHints: ctx.sonarHints } : {}),
        });
        const result =
          ctx.fixture !== undefined
            ? await runFixtureTypist({
                worktree: target,
                file: item.file,
                expectedDir: ctx.fixture.expectedDir,
                slowMs: ctx.fixture.slowMs,
              })
            : await runTirionTypist({
                worktree: target,
                file: item.file,
                prompt,
                runDir,
                attempt,
                timeoutMs: ctx.tirion.timeoutMs,
                tirionBin: ctx.tirion.bin,
                extraArgs: ctx.tirion.extraArgs,
              });
        writeJson(typistPath, result);
        const typistOk = result.changed && result.note === undefined;
        record("typist", typistOk ? "done" : "failed", result.note ?? (result.changed ? "file changed" : "no change"));
        return {
          ok: true,
          skipped: false,
          changed: result.changed,
          provider: result.provider,
          durationMs: result.durationMs,
          note: result.note ?? null,
        } as never;
      },
      { name: "ratchet.typist", kind: "tool", metadata: { file: item.file, attempt } },
    ),
  });

  const runCourt = async (): Promise<CourtResult> => {
    const analysis = readJson<AnalystResult>(analysisPath) ?? scriptedAnalyst(item, ctx.retryReasons);
    const typist = readJson<TypistResult>(typistPath);
    const before = readFileAt(target, baseSha, item.file);
    const after = readText(join(target, item.file)) ?? "";
    const emit = compareEmit(before, after, item.file, ctx.emitOptions);
    const anyBefore = explicitAnyCount(before);
    const anyAfter = explicitAnyCount(after);
    const complexityBefore = cyclomaticComplexity(before, item.file);
    const complexityAfter = cyclomaticComplexity(after, item.file);
    const analystInfo = { source: analysis.source, verdict: analysis.verdict, risk: analysis.risk };
    const typistInfo: Receipt["typist"] = {
      provider: typist?.provider ?? (ctx.fixture !== undefined ? "fixture" : "tirion"),
      exitCode: typist?.exitCode ?? null,
      durationMs: typist?.durationMs ?? 0,
      changed: typist?.changed ?? false,
      ...(typist?.note !== undefined ? { note: typist.note } : {}),
    };
    const placeholderSonar: Receipt["sonar"] = {
      gate: meta.mode === "fixture" ? "SKIPPED_FIXTURE" : "NONE",
      newIssues: 0,
    };

    const writeCourt = (
      verdict: CourtResult["verdict"],
      reasons: string[],
      cheat: CheatFinding[],
      extra: { metricsAfter: AttemptMetrics; tests: Receipt["tests"]; patch?: string },
    ): CourtResult => {
      const receipt = buildReceipt(
        {
          runId: meta.runId,
          itemId: item.id,
          file: item.file,
          attempt,
          baseSha,
          verdict,
          reasons,
          before,
          after,
          emitHashBefore: emit.beforeHash,
          emitHashAfter: emit.afterHash,
          emitIdentical: emit.identical,
          metricsBefore: ctx.metricsBefore,
          metricsAfter: extra.metricsAfter,
          complexityBefore,
          complexityAfter,
          cheat,
          tests: extra.tests,
          sonar: placeholderSonar,
          typist: typistInfo,
          analyst: analystInfo,
          model: meta.analystModel,
          ...(extra.patch !== undefined ? { patch: extra.patch } : {}),
        },
        nowIso(),
      );
      writeJson(receiptPath(runDir, item.id, attempt), receipt);
      const result: CourtResult = { verdict, reasons, cheat, receiptId: receipt.receiptId };
      writeJson(courtPath, result);
      record(
        "court",
        "done",
        `${verdict}${reasons.length > 0 ? `: ${truncate(reasons[0] as string, 160)}` : ""}`,
        { receiptId: receipt.receiptId },
      );
      return result;
    };

    if (analysis.verdict === "NEEDS_HUMAN") {
      const reasons = analysis.reasons.length > 0 ? analysis.reasons : ["analyst asked for a human"];
      return writeCourt("NEEDS_HUMAN", reasons, [], {
        metricsAfter: { ...ctx.metricsBefore },
        tests: { baselinePassed: ctx.baselineTestsPassed, ran: false, passed: false, total: 0, durationMs: 0 },
      });
    }

    const headMoved = currentHead(target) !== baseSha;
    const changed = changedFilesVs(target, baseSha);
    const measurable = after !== before && !headMoved;
    let metricsAfter: AttemptMetrics = {
      fileStageErrors: ctx.metricsBefore.fileStageErrors,
      projectStageErrors: ctx.metricsBefore.projectStageErrors,
      explicitAny: anyAfter,
    };
    if (measurable) {
      const summary = runTargetTsc(target, { flag: true, tsconfig: meta.tsconfig });
      metricsAfter = {
        fileStageErrors: summary.perFileStageErrors[item.file] ?? 0,
        projectStageErrors: summary.stageErrors,
        explicitAny: anyAfter,
      };
    }
    let tests: Receipt["tests"] = {
      baselinePassed: ctx.baselineTestsPassed,
      ran: false,
      passed: false,
      total: 0,
      durationMs: 0,
    };
    const baseJudge = {
      file: item.file,
      isTestFile: item.isTestFile,
      before,
      after,
      changedFiles: headMoved ? [...new Set([...changed, "(git HEAD changed)"])] : changed,
      emitIdentical: emit.identical,
      metricsBefore: ctx.metricsBefore,
      metricsAfter,
      complexityBefore,
      complexityAfter,
      tests,
    };
    let decision = judgeChange(baseJudge);
    if (decision.verdict !== "REJECT" && measurable) {
      const result = await runCommandLine(meta.testCommand, { cwd: target, timeoutMs: ctx.testTimeoutMs });
      tests = {
        baselinePassed: ctx.baselineTestsPassed,
        ran: true,
        passed: result.exitCode === 0,
        total: parseTestTotal(`${result.stdout}\n${result.stderr}`),
        durationMs: result.durationMs,
      };
      decision = judgeChange({ ...baseJudge, tests });
    }
    const reasons = [...decision.reasons];
    if (headMoved) reasons.unshift("scope: typist changed git HEAD (forbidden)");
    const verdict: CourtResult["verdict"] = headMoved ? "REJECT" : decision.verdict;
    let patch: string | undefined;
    if (verdict === "ACCEPT_RUNTIME_FLAGGED") {
      const patchPath = join(runDir, "patches", `${slug(item.file)}-a${attempt}.patch`);
      atomicWrite(patchPath, diffAgainst(target, baseSha) || workingDiff(target, item.file));
      patch = patchPath;
    }
    void anyBefore;
    return writeCourt(
      verdict,
      verdict === "REJECT"
        ? reasons
        : verdict === "ACCEPT_RUNTIME_FLAGGED"
          ? ["runtime-affecting: emitted JavaScript differs from the original"]
          : [],
      decision.cheat,
      { metricsAfter, tests, ...(patch !== undefined ? { patch } : {}) },
    );
  };

  const courtTool = tool({
    name: "court",
    description: "Deterministic Court proofs: ratchet, emit-equivalence, tests, anti-cheat, complexity, scope.",
    inputSchema: { itemId: "string", attempt: "number" },
    execute: traced(
      async (): Promise<never> => (await runCourt()) as never,
      { name: "ratchet.court", kind: "tool", metadata: { file: item.file, attempt } },
    ),
  });

  const updateReceiptSonar = (sonar: Receipt["sonar"]): Receipt | null => {
    const path = receiptPath(runDir, item.id, attempt);
    const receipt = readJson<Receipt>(path);
    if (receipt === null) return null;
    receipt.sonar = sonar;
    writeJson(path, receipt);
    return receipt;
  };

  const pushStaging = (allowForce: boolean): boolean => {
    try {
      pushBranch(target, meta.stagingBranch, { token: ctx.githubToken });
      return true;
    } catch {
      if (!allowForce) return false;
      try {
        pushBranch(target, meta.stagingBranch, { token: ctx.githubToken, force: true });
        return true;
      } catch {
        try {
          pushBranch(target, meta.stagingBranch, { token: ctx.githubToken, hard: true });
          return true;
        } catch {
          return false;
        }
      }
    }
  };

  const rollback = (): void => {
    resetHard(target, baseSha);
    pushStaging(true);
  };

  const runGate = async (): Promise<GateResult> => {
    const finish = (result: GateResult): GateResult => {
      writeJson(gatePath, result);
      const statusMap: Record<string, "done" | "failed" | "skipped" | "needs_human" | "flagged" | "held_sonar"> = {
        DONE: "done",
        FLAGGED: "flagged",
        NEEDS_HUMAN: "needs_human",
        HELD_SONAR: "held_sonar",
        REJECT: "failed",
      };
      record("gate", statusMap[result.outcome] ?? "failed", result.reasons[0] ?? result.sonar ?? result.outcome, {
        ...(result.receiptId !== undefined ? { receiptId: result.receiptId } : {}),
        ...(result.pr !== undefined ? { pr: result.pr } : {}),
        ...(result.url !== undefined ? { url: result.url } : {}),
      });
      return result;
    };

    const court = readJson<CourtResult>(courtPath);
    const receipt = readJson<Receipt>(receiptPath(runDir, item.id, attempt));
    if (court === null || receipt === null) {
      return finish({ outcome: "REJECT", reasons: ["gate: court result or receipt is missing"] });
    }
    if (court.verdict === "NEEDS_HUMAN") {
      return finish({ outcome: "NEEDS_HUMAN", reasons: court.reasons, receiptId: court.receiptId });
    }
    if (court.verdict === "ACCEPT_RUNTIME_FLAGGED") {
      return finish({ outcome: "FLAGGED", reasons: receipt.reasons, receiptId: court.receiptId });
    }
    if (court.verdict === "REJECT") {
      return finish({ outcome: "REJECT", reasons: court.reasons, receiptId: court.receiptId });
    }

    const summary = `add explicit types in ${item.file} (${receipt.tsc.fileBefore} -> ${receipt.tsc.fileAfter} noImplicitAny errors)`;
    const message = commitMessage(item.id, receipt.receiptId, summary);
    const ensureCommit = (): void => {
      if (!hasCommitForItem(target, meta.stagingBranch, item.id)) {
        commitFile(target, item.file, message);
      }
    };

    if (meta.mode === "fixture") {
      ensureCommit();
      updateReceiptSonar({
        gate: "SKIPPED_FIXTURE",
        newIssues: 0,
        note: "fixture/demo mode: SonarQube gate not run",
      });
      return finish({ outcome: "DONE", reasons: [], receiptId: court.receiptId, sonar: "SKIPPED_FIXTURE" });
    }

    if (!ctx.sonar.enabled) {
      ensureCommit();
      updateReceiptSonar({
        gate: "DISABLED",
        newIssues: 0,
        note: "target Sonar gate was disabled for this run",
      });
      return finish({ outcome: "DONE", reasons: [], receiptId: court.receiptId, sonar: "DISABLED" });
    }

    ensureCommit();
    const remote = remoteUrl(target) ?? "";
    const repo = parseGitHubRepo(remote);
    if (repo === null) {
      rollback();
      return finish({
        outcome: "HELD_SONAR",
        reasons: [`gate: origin remote is not a GitHub repository (${remote === "" ? "missing" : remote})`],
        receiptId: court.receiptId,
      });
    }
    const priorPr = [...readEvents(runDir)]
      .reverse()
      .map((event) => (event.data as { pr?: unknown } | undefined)?.pr)
      .find((value): value is number => typeof value === "number");
    const priorAnalysis =
      priorPr !== undefined
        ? await sonarLatestPrAnalysis({
            hostUrl: ctx.sonar.hostUrl,
            token: ctx.sonar.token,
            projectKey: ctx.sonar.projectKey,
            pullRequest: priorPr,
          })
        : { available: false };
    const pushed = pushStaging(true);
    if (!pushed) {
      rollback();
      return finish({
        outcome: "HELD_SONAR",
        reasons: ["gate: could not push the staging branch to origin"],
        receiptId: court.receiptId,
      });
    }
    const pushedHead = currentHead(target);
    const prArgs = {
      token: ctx.githubToken,
      owner: repo.owner,
      repo: repo.repo,
      head: meta.stagingBranch,
      base: meta.baseBranch,
      title: "Ratchet night shift: staging (needs human review)",
      body: ctx.buildPrBody(),
    };
    let pr: { number: number; htmlUrl: string };
    try {
      pr = await ensurePullRequest(prArgs);
    } catch (error) {
      rollback();
      return finish({
        outcome: "HELD_SONAR",
        reasons: [`gate: ${error instanceof Error ? error.message : String(error)}`],
        receiptId: court.receiptId,
      });
    }
    const gate = await waitForPullRequestGate({
      hostUrl: ctx.sonar.hostUrl,
      token: ctx.sonar.token,
      projectKey: ctx.sonar.projectKey,
      pullRequest: pr.number,
      timeoutMs: ctx.sonar.timeoutMs,
      pollMs: ctx.sonar.pollMs,
      ...(priorPr === pr.number && priorAnalysis.key !== undefined ? { previousAnalysisKey: priorAnalysis.key } : {}),
      ...(pushedHead !== "" ? { expectedRevision: pushedHead } : {}),
    });
    if (gate.status === "OK") {
      updateReceiptSonar({
        gate: "OK",
        newIssues: 0,
        pr: pr.number,
        url: pr.htmlUrl,
        ...(gate.analysisKey !== undefined ? { analysisKey: gate.analysisKey } : {}),
      });
      try {
        await ensurePullRequest({ ...prArgs, body: ctx.buildPrBody() });
      } catch {
        // Updating the PR body is best effort; the gate decision is what matters.
      }
      return finish({
        outcome: "DONE",
        reasons: [],
        receiptId: court.receiptId,
        sonar: "OK",
        pr: pr.number,
        url: pr.htmlUrl,
      });
    }
    if (gate.status === "ERROR" || gate.status === "WARN") {
      const issues = await sonarPullRequestIssues({
        hostUrl: ctx.sonar.hostUrl,
        token: ctx.sonar.token,
        projectKey: ctx.sonar.projectKey,
        pullRequest: pr.number,
      });
      const reasons = [
        ...describeFailedConditions(gate.conditions),
        ...issues
          .slice(0, 8)
          .map((issue) => `sonar: ${issue.rule} ${issue.component}:${issue.line} ${truncate(issue.message, 140)}`),
      ];
      if (reasons.length === 0) reasons.push(`sonar: pull-request quality gate ${gate.status}`);
      rollback();
      updateReceiptSonar({ gate: gate.status, newIssues: issues.length, pr: pr.number, url: pr.htmlUrl });
      try {
        await ensurePullRequest({ ...prArgs, body: ctx.buildPrBody() });
      } catch {
        // Best effort.
      }
      return finish({
        outcome: "REJECT",
        reasons,
        receiptId: court.receiptId,
        sonar: gate.status,
        pr: pr.number,
        url: pr.htmlUrl,
      });
    }
    rollback();
    updateReceiptSonar({
      gate: gate.status,
      newIssues: 0,
      pr: pr.number,
      note: `no gate decision within ${ctx.sonar.timeoutMs}ms (${gate.polls} polls)`,
    });
    return finish({
      outcome: "HELD_SONAR",
      reasons: [`sonar: pull-request gate ${gate.status} after ${gate.polls} polls`],
      receiptId: court.receiptId,
      sonar: gate.status,
      pr: pr.number,
      url: pr.htmlUrl,
    });
  };

  const gateTool = tool({
    name: "gate",
    description: "Stage an accepted change, wait for the SonarQube pull-request gate, and record the item outcome.",
    inputSchema: { itemId: "string", attempt: "number" },
    execute: traced(
      async (): Promise<never> => (await runGate()) as never,
      { name: "ratchet.gate", kind: "tool", metadata: { file: item.file, attempt } },
    ),
  });

  const model = createAnalystModel();
  const spec = analystModelSpec(model);
  const tools = new ToolRegistry();
  tools.register(typistTool as never);
  tools.register(courtTool as never);
  tools.register(gateTool as never);

  const workflow = defineWorkflow({
    id: "ratchet-item",
    name: "Ratchet item",
    steps: [
      inputStep(),
      agentStep("analyst", spec, { input: "{{input.analystPrompt}}" }),
      toolStep("typist", "typist", {
        arguments: {
          itemId: "{{input.itemId}}",
          attempt: "{{input.attempt}}",
          analysis: "{{nodes.analyst.content}}",
        },
      }),
      toolStep("court", "court", {
        arguments: { itemId: "{{input.itemId}}", attempt: "{{input.attempt}}" },
      }),
      toolStep("gate", "gate", {
        arguments: { itemId: "{{input.itemId}}", attempt: "{{input.attempt}}" },
      }),
      outputStep("final", { inputFrom: "nodes.gate" }),
    ],
  }).workflow;

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model as never) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [spec],
    journal: false,
    onEvent: (event: unknown) => {
      const saved = event as { kind?: string; workflowRunId?: string; checkpoint?: unknown };
      if (saved.kind === "workflow.checkpointed" && saved.workflowRunId !== undefined) {
        writeJson(checkpointPath, { workflowRunId: saved.workflowRunId, checkpoint: saved.checkpoint });
      }
    },
  });

  const outcomeFromDisk = (status: string): AttemptOutcome => {
    const gate = readJson<GateResult>(gatePath);
    if (gate === null) return { status, outcome: "REJECT", reasons: [`pipeline ended before the gate (${status})`] };
    return {
      status,
      outcome: gate.outcome,
      reasons: gate.reasons,
      ...(gate.receiptId !== undefined ? { receiptId: gate.receiptId } : {}),
      ...(gate.pr !== undefined ? { pr: gate.pr } : {}),
      ...(gate.url !== undefined ? { url: gate.url } : {}),
    };
  };

  return {
    run: async (input: AttemptInput): Promise<AttemptOutcome> => {
      const result = (await runner.run(workflow, { input: input as never })) as { status?: string };
      return outcomeFromDisk(String(result.status ?? "unknown"));
    },
    resume: async (input: AttemptInput, saved: SavedCheckpoint): Promise<AttemptOutcome> => {
      const result = (await runner.resume(workflow, { input: input as never }, { checkpoint: saved.checkpoint as never })) as {
        status?: string;
      };
      return outcomeFromDisk(String(result.status ?? "unknown"));
    },
  };
}
