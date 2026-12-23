import { join } from "node:path";
import { isLiveAnalystConfigured, buildAnalystPrompt } from "./analyst";
import { runCommandLine } from "./commands";
import { explicitAnyCount } from "./court";
import { safeLoadCompilerOptions } from "./emit";
import {
  changedFiles,
  currentHead,
  ensureBranch,
  git,
  readFileAt,
  resetHard,
} from "./git";
import { appendHeartbeat } from "./heartbeat";
import {
  appendEvent,
  attemptPosition,
  finalStatus,
  newRunId,
  readEvents,
  readMeta,
  readState,
  writeMeta,
  writeState,
} from "./ledger";
import { buildQueue } from "./mapper";
import {
  createRunMemoryStore,
  extractExportedSignatures,
  installRunTraceSink,
  recallContextHints,
  rememberAcceptedChange,
  rememberLesson,
  traced,
} from "./memory";
import { buildPullRequestBody, writeReports } from "./reporter";
import { sonarFileIssues } from "./sonar";
import { runTargetTsc } from "./tsc";
import type {
  AttemptMetrics,
  Baseline,
  FinalStatus,
  LedgerEvent,
  QueueItem,
  Receipt,
  RunMeta,
  RunMode,
  RunState,
  StageName,
} from "./types";
import { appendLine, nowIso, readJson, readText, truncate, writeJson } from "./util";
import {
  attemptDir,
  createAttemptPipeline,
  receiptPath,
  type AttemptContext,
  type AttemptInput,
  type AttemptOutcome,
  type SavedCheckpoint,
} from "./workflow";

export interface RunOptions {
  targetDir: string;
  runDir: string;
  mode: RunMode;
  stage: StageName;
  targetLabel?: string;
  tsconfig?: string;
  baseBranch?: string;
  stagingBranch?: string;
  maxMinutes: number;
  maxTirionCalls: number;
  maxAttempts: number;
  /** Set by the CLI when --max-minutes was passed explicitly; lets a resume raise the budget of a completed run. */
  resumeLimits?: boolean;
  heartbeatSeconds: number;
  testCommand: string;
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
  webhookUrl?: string;
  skipReport?: boolean;
  log?: (line: string) => void;
  now?: () => number;
}

export interface RunSummary {
  meta: RunMeta;
  stopReason: string;
  queued: number;
  accepted: number;
  flagged: number;
  needsHuman: number;
  heldSonar: number;
  pending: number;
  finalStageErrors: number;
  report?: { mdPath: string; htmlPath: string; webhookSent: boolean };
}

const BASELINE_FILE = "baseline.json";
const QUEUE_FILE = "queue.json";

function countTirionCalls(events: LedgerEvent[]): number {
  return events.filter(
    (event) => event.stage === "typist" && (event.status === "done" || event.status === "failed"),
  ).length;
}

function countsByStatus(events: LedgerEvent[], queue: QueueItem[]): Record<FinalStatus | "PENDING", number> {
  const counts: Record<FinalStatus | "PENDING", number> = {
    DONE: 0,
    FLAGGED: 0,
    NEEDS_HUMAN: 0,
    HELD_SONAR: 0,
    PENDING: 0,
  };
  for (const item of queue) {
    const status = finalStatus(events, item.id);
    counts[status ?? "PENDING"] += 1;
  }
  return counts;
}

function readCheckpoint(runDir: string, itemId: string, attempt: number): SavedCheckpoint | null {
  return readJson<SavedCheckpoint>(join(attemptDir(runDir, itemId, attempt), "checkpoint.json"));
}

function checkpointPosition(saved: SavedCheckpoint): { next: string[]; completed: string[]; superstep: number } {
  const cp = saved.checkpoint as { nextNodeIds?: unknown; completedNodeIds?: unknown; superstep?: unknown };
  return {
    next: Array.isArray(cp.nextNodeIds) ? cp.nextNodeIds.map(String) : [],
    completed: Array.isArray(cp.completedNodeIds) ? cp.completedNodeIds.map(String) : [],
    superstep: Number(cp.superstep ?? 0),
  };
}

/** Prepare the target repo for a fresh run: validate git, clean tree, compute baseline and queue. */
async function initialiseRun(
  options: RunOptions,
  meta: RunMeta,
  emit: (line: string) => void,
): Promise<{ queue: QueueItem[]; baseline: Baseline; state: RunState }> {
  const tsconfig = meta.tsconfig;
  if (git(options.targetDir, ["rev-parse", "--is-inside-work-tree"], { allowFail: true }).status !== 0) {
    throw new Error(`target ${options.targetDir} is not a git repository`);
  }
  const dirty = changedFiles(options.targetDir);
  if (dirty.length > 0) {
    throw new Error(
      `target working tree is not clean (${dirty.slice(0, 5).join(", ")}). Commit or stash those changes first.`,
    );
  }
  emit("baseline_tsc baseline");
  const baseTsc = runTargetTsc(options.targetDir, { flag: false, tsconfig });
  emit("baseline_tsc stage");
  const stageTsc = runTargetTsc(options.targetDir, { flag: true, tsconfig });
  const mapping = buildQueue(options.targetDir, stageTsc, tsconfig);
  const queue = mapping.items;
  const baselineTests = await runCommandLine(meta.testCommand, {
    cwd: options.targetDir,
    timeoutMs: options.testTimeoutMs,
  });
  const testsPassed = baselineTests.exitCode === 0;
  const baseline: Baseline = {
    createdAt: nowIso(),
    stage: meta.stage,
    filesInScope: mapping.files.length,
    queuedFiles: mapping.items.length,
    totalErrors: baseTsc.totalErrors,
    stageErrors: stageTsc.stageErrors,
    explicitAnyInScope: mapping.explicitAnyInScope,
    suppressionInScope: mapping.suppressionsInScope,
    testsPassed,
    testCommand: meta.testCommand,
  };
  writeJson(join(options.runDir, QUEUE_FILE), queue);
  writeJson(join(options.runDir, BASELINE_FILE), baseline);
  emit(
    `baseline_done files=${baseline.filesInScope} queued=${baseline.queuedFiles} stage_errors=${baseline.stageErrors} baseline_errors=${baseline.totalErrors} tests_passed=${String(testsPassed)}`,
  );
  if (!testsPassed) {
    throw new Error("the target test suite fails on the baseline; refusing to run a night shift on a red suite");
  }
  const state: RunState = {
    projectStageErrors: stageTsc.stageErrors,
    perFileStageErrors: stageTsc.perFileStageErrors,
  };
  writeState(options.runDir, state);
  return { queue, baseline, state };
}

/**
 * Run the night shift: a durable Omega workflow per queued file, with Court proofs,
 * Tirion edits and the SonarQube pull-request gate. Safe to restart after kill -9.
 */
export async function runNightShift(options: RunOptions): Promise<RunSummary> {
  const runDir = options.runDir;
  const now = options.now ?? ((): number => Date.now());
  const log =
    options.log ??
    ((line: string): void => {
      process.stdout.write(`${line}\n`);
    });
  const emit = (text: string): void => {
    const line = `${nowIso()} ${text}`;
    // The heartbeat log is separate; night.log holds steps only.
    appendLine(join(runDir, "night.log"), line);
    log(line);
  };

  let existingMeta = readMeta(runDir);
  if (
    existingMeta !== null &&
    existingMeta.completed === true &&
    options.resumeLimits === true &&
    options.maxMinutes > existingMeta.maxMinutes
  ) {
    // A completed run stopped on its time budget may be resumed with an explicitly larger
    // --max-minutes (for example after a paused interval). The new cap is persisted in run-meta.json.
    const oldMaxMinutes = existingMeta.maxMinutes;
    const previousEnd = existingMeta.endedAt ?? "?";
    const extended: RunMeta = {
      ...existingMeta,
      completed: false,
      maxMinutes: options.maxMinutes,
      maxTirionCalls: Math.max(existingMeta.maxTirionCalls, options.maxTirionCalls),
      maxAttempts: Math.max(existingMeta.maxAttempts, options.maxAttempts),
    };
    delete extended.endedAt;
    existingMeta = extended;
    writeMeta(runDir, existingMeta);
    emit(
      `run_limit_extended max_minutes=${oldMaxMinutes}->${existingMeta.maxMinutes} max_tirion_calls=${existingMeta.maxTirionCalls} (previous end ${previousEnd})`,
    );
  }
  if (existingMeta !== null && existingMeta.completed === true) {
    emit(`run_already_completed run=${existingMeta.runId} ended=${existingMeta.endedAt ?? "?"}`);
    const events = readEvents(runDir);
    const queue = readJson<QueueItem[]>(join(runDir, QUEUE_FILE)) ?? [];
    const counts = countsByStatus(events, queue);
    const state = readState(runDir);
    return {
      meta: existingMeta,
      stopReason: "already_completed",
      queued: queue.length,
      accepted: counts.DONE,
      flagged: counts.FLAGGED,
      needsHuman: counts.NEEDS_HUMAN,
      heldSonar: counts.HELD_SONAR,
      pending: counts.PENDING,
      finalStageErrors: state?.projectStageErrors ?? 0,
    };
  }

  const meta: RunMeta = existingMeta ?? {
    mode: options.mode,
    runId: newRunId(options.stage),
    startedAt: nowIso(),
    target: options.targetDir,
    targetLabel: options.targetLabel ?? options.targetDir.split(/[\\/]/).filter(Boolean).at(-1) ?? "target",
    stage: options.stage,
    maxMinutes: options.maxMinutes,
    maxTirionCalls: options.maxTirionCalls,
    maxAttempts: options.maxAttempts,
    heartbeatSeconds: options.heartbeatSeconds,
    sonarGate: options.sonar.enabled,
    testCommand: options.testCommand,
    tsconfig: options.tsconfig ?? "tsconfig.json",
    analystModel: isLiveAnalystConfigured() ? (process.env.OMEGA_LIVE_MODEL ?? "vertex") : "scripted-analyst (rules-based)",
    tirionBin: options.tirion.bin,
    baseBranch: options.baseBranch ?? "main",
    stagingBranch: options.stagingBranch ?? "night-shift/staging",
  };
  if (existingMeta === null) {
    writeMeta(runDir, meta);
  }
  const resumed = existingMeta !== null;
  emit(
    `run_${resumed ? "resumed" : "started"} run=${meta.runId} mode=${meta.mode} target=${meta.targetLabel} stage=${meta.stage} sonar_gate=${String(meta.sonarGate)}`,
  );
  appendEvent(runDir, {
    runId: meta.runId,
    itemId: "run",
    stage: "run",
    status: resumed ? "resumed" : "start",
    note: resumed ? "process restarted" : `mode=${meta.mode}`,
  });

  let queue: QueueItem[];
  let baseline: Baseline;
  let state: RunState;
  if (resumed) {
    queue = readJson<QueueItem[]>(join(runDir, QUEUE_FILE)) ?? [];
    const savedBaseline = readJson<Baseline>(join(runDir, BASELINE_FILE));
    const savedState = readState(runDir);
    if (savedBaseline === null || savedState === null) {
      throw new Error("cannot resume: runs/queue.json, baseline.json or state.json is missing");
    }
    baseline = savedBaseline;
    state = savedState;
  } else {
    ensureBranch(options.targetDir, meta.stagingBranch, meta.baseBranch);
    const initial = await initialiseRun(options, meta, emit);
    queue = initial.queue;
    baseline = initial.baseline;
    state = initial.state;
  }

  const memoryStore = createRunMemoryStore(runDir);
  const stopTraceSink = installRunTraceSink(runDir);

  let stopReason = "queue_exhausted";
  let currentItem = "idle";
  const startedAtMs = Date.parse(meta.startedAt);
  const heartbeatMs = Math.max(1000, meta.heartbeatSeconds * 1000);
  const heartbeat = setInterval(() => {
    appendHeartbeat(runDir, currentItem);
  }, heartbeatMs);
  heartbeat.unref();
  // Record one beat immediately so even a very short run proves it was alive.
  appendHeartbeat(runDir, currentItem);

  const budgetStop = (): string | null => {
    if (meta.maxMinutes > 0 && (now() - startedAtMs) / 60_000 >= meta.maxMinutes) return "max_minutes";
    if (meta.maxTirionCalls > 0 && countTirionCalls(readEvents(runDir)) >= meta.maxTirionCalls) {
      return "max_tirion_calls";
    }
    return null;
  };

  try {
    for (const item of queue) {
      const already = finalStatus(readEvents(runDir), item.id);
      if (already !== null) {
        emit(`skip ${item.file}: ${already}`);
        continue;
      }
      currentItem = item.file;
      for (;;) {
        const budget = budgetStop();
        if (budget !== null) {
          stopReason = budget;
          emit(`budget_stop reason=${budget}`);
          break;
        }
        const position = attemptPosition(readEvents(runDir), item.id);
        const attempt = position.attempt;
        if (attempt > meta.maxAttempts) {
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "item",
            attempt: meta.maxAttempts,
            status: "needs_human",
            note: "max attempts reached",
          });
          emit(`item_needs_human ${item.file} attempts=${meta.maxAttempts}`);
          break;
        }
        const dir = attemptDir(runDir, item.id, attempt);
        const existingInput = readJson<AttemptInput>(join(dir, "input.json"));
        const checkpoint = readCheckpoint(runDir, item.id, attempt);
        const inFlight = position.inFlight;
        const base = inFlight && existingInput !== null ? existingInput.baseSha : currentHead(options.targetDir);
        let resumePosition: { next: string[]; completed: string[]; superstep: number } | null = null;
        if (inFlight && existingInput !== null && checkpoint !== null) {
          resumePosition = checkpointPosition(checkpoint);
          const typistPending = resumePosition.next.includes("typist") || resumePosition.next.includes("analyst");
          if (typistPending) {
            resetHard(options.targetDir, base);
          } else {
            git(options.targetDir, ["checkout", "-q", meta.stagingBranch], { allowFail: true });
          }
        } else {
          resetHard(options.targetDir, base);
        }

        const retryReasons = readJson<string[]>(join(dir, "reasons.json")) ?? [];
        const memoryHints = await recallContextHints(memoryStore, meta.runId, item);
        const sonarHints = options.sonar.enabled
          ? (
              await sonarFileIssues({
                hostUrl: options.sonar.hostUrl,
                token: options.sonar.token,
                projectKey: options.sonar.projectKey,
                file: item.file,
              })
            )
              .slice(0, 5)
              .map((issue) => `${issue.rule} L${issue.line}: ${truncate(issue.message, 120)}`)
          : [];
        const analystPrompt =
          existingInput?.analystPrompt ??
          buildAnalystPrompt(item, attempt, retryReasons, readFileAt(options.targetDir, base, item.file), {
            memory: memoryHints,
            sonarIssues: sonarHints,
          });
        const input: AttemptInput = existingInput ?? {
          itemId: item.id,
          attempt,
          baseSha: base,
          analystPrompt,
        };
        if (existingInput === null) writeJson(join(dir, "input.json"), input);

        if (resumePosition === null) {
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "attempt",
            attempt,
            status: "start",
            baseSha: base,
          });
          emit(
            `item_start ${item.file} attempt=${attempt} base=${base.slice(0, 8)} stage_errors=${item.stageErrors} depth=${item.depth}`,
          );
        } else {
          const from = resumePosition.next.join(",") === "" ? "final" : resumePosition.next.join(",");
          const kept = resumePosition.completed.join(",") === "" ? "none" : resumePosition.completed.join(",");
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "attempt",
            attempt,
            status: "resumed",
            baseSha: base,
            note: `from ${from} (superstep ${resumePosition.superstep}; kept ${kept})`,
            data: { next: resumePosition.next, superstep: resumePosition.superstep, completed: resumePosition.completed },
          });
          emit(
            `resumed ${item.file} attempt=${attempt} from=${from} superstep=${resumePosition.superstep} kept=${kept}`,
          );
        }

        const beforeContent = readFileAt(options.targetDir, base, item.file);
        const metricsBefore: AttemptMetrics = {
          fileStageErrors: state.perFileStageErrors[item.file] ?? item.stageErrors,
          projectStageErrors: state.projectStageErrors,
          explicitAny: explicitAnyCount(beforeContent),
        };
        const context: AttemptContext = {
          runDir,
          meta,
          item,
          attempt,
          baseSha: base,
          retryReasons,
          metricsBefore,
          emitOptions: safeLoadCompilerOptions(options.targetDir, meta.tsconfig),
          baselineTestsPassed: baseline.testsPassed,
          testTimeoutMs: options.testTimeoutMs,
          tirion: options.tirion,
          sonar: options.sonar,
          githubToken: options.githubToken,
          ...(options.fixture !== undefined ? { fixture: options.fixture } : {}),
          modelSource: isLiveAnalystConfigured() ? "live" : "scripted",
          memoryHints,
          sonarHints,
          buildPrBody: () => buildPullRequestBody(runDir),
          log: emit,
        };
        const pipeline = createAttemptPipeline(context);
        let outcome: AttemptOutcome;
        try {
          const runPipeline = traced(
            async (): Promise<AttemptOutcome> =>
              resumePosition !== null && checkpoint !== null
                ? pipeline.resume(input, checkpoint)
                : pipeline.run(input),
            { name: "ratchet.attempt", kind: "chain", metadata: { file: item.file, attempt } },
          );
          outcome = await runPipeline();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          emit(`workflow_error ${item.file} attempt=${attempt}: ${truncate(message, 300)}`);
          outcome = { status: "failed", outcome: "REJECT", reasons: [`pipeline error: ${truncate(message, 400)}`] };
        }

        if (outcome.outcome === "DONE") {
          const receipt = readJson<Receipt>(receiptPath(runDir, item.id, attempt));
          const currentState = readState(runDir) ?? state;
          if (receipt !== null) {
            currentState.projectStageErrors = receipt.tsc.projectAfter;
            currentState.perFileStageErrors = {
              ...currentState.perFileStageErrors,
              [item.file]: receipt.tsc.fileAfter,
            };
            writeState(runDir, currentState);
            state = currentState;
          }
          const acceptedText = readText(join(options.targetDir, item.file)) ?? "";
          const signatures = extractExportedSignatures(acceptedText, item.file);
          await rememberAcceptedChange(
            memoryStore,
            meta.runId,
            item.file,
            signatures,
            receipt?.tsc.fileBefore ?? item.stageErrors,
            receipt?.tsc.fileAfter ?? 0,
          );
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "item",
            attempt,
            status: "done",
            note: `accepted (gate=${receipt?.sonar.gate ?? "?"})`,
            data: {
              ...(outcome.receiptId !== undefined ? { receiptId: outcome.receiptId } : {}),
              ...(outcome.pr !== undefined ? { pr: outcome.pr } : {}),
              ...(outcome.url !== undefined ? { url: outcome.url } : {}),
            },
          });
          emit(
            `item_done ${item.file} attempt=${attempt} errors=${receipt?.tsc.fileBefore ?? "?"}->${receipt?.tsc.fileAfter ?? "?"} emit=${receipt?.emitIdentical === true ? "identical" : "differs"} gate=${receipt?.sonar.gate ?? "?"}`,
          );
          break;
        }
        if (outcome.outcome === "FLAGGED" || outcome.outcome === "NEEDS_HUMAN" || outcome.outcome === "HELD_SONAR") {
          resetHard(options.targetDir, base);
          await rememberLesson(memoryStore, meta.runId, item.file, outcome.outcome, outcome.reasons);
          const status =
            outcome.outcome === "FLAGGED" ? "flagged" : outcome.outcome === "NEEDS_HUMAN" ? "needs_human" : "held_sonar";
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "item",
            attempt,
            status,
            note: truncate(outcome.reasons.join("; ") || outcome.outcome, 400),
            data: {
              reasons: outcome.reasons.slice(0, 12),
              ...(outcome.receiptId !== undefined ? { receiptId: outcome.receiptId } : {}),
            },
          });
          emit(`item_${status} ${item.file} attempt=${attempt}: ${truncate(outcome.reasons.join("; "), 220)}`);
          break;
        }
        resetHard(options.targetDir, base);
        await rememberLesson(memoryStore, meta.runId, item.file, "REJECT", outcome.reasons);
        const reasonText = outcome.reasons.join("; ") || "rejected";
        appendEvent(runDir, {
          runId: meta.runId,
          itemId: item.id,
          stage: "attempt",
          attempt,
          status: "failed",
          note: truncate(reasonText, 400),
          data: { reasons: outcome.reasons.slice(0, 12) },
        });
        emit(`attempt_rejected ${item.file} attempt=${attempt}: ${truncate(reasonText, 300)}`);
        if (attempt >= meta.maxAttempts) {
          appendEvent(runDir, {
            runId: meta.runId,
            itemId: item.id,
            stage: "item",
            attempt,
            status: "needs_human",
            note: `max attempts reached: ${truncate(reasonText, 300)}`,
            data: { reasons: outcome.reasons.slice(0, 12) },
          });
          emit(`item_needs_human ${item.file} attempts=${attempt}`);
          break;
        }
        writeJson(join(attemptDir(runDir, item.id, attempt + 1), "reasons.json"), outcome.reasons.slice(0, 12));
        appendHeartbeat(runDir, currentItem);
      }
      appendHeartbeat(runDir, currentItem);
      if (stopReason !== "queue_exhausted") break;
    }
  } finally {
    clearInterval(heartbeat);
    stopTraceSink();
  }

  const finalTsc = runTargetTsc(options.targetDir, { flag: true, tsconfig: meta.tsconfig });
  state.projectStageErrors = finalTsc.stageErrors;
  state.perFileStageErrors = finalTsc.perFileStageErrors;
  writeState(runDir, state);
  meta.endedAt = nowIso();
  meta.completed = true;
  writeMeta(runDir, meta);
  appendEvent(runDir, {
    runId: meta.runId,
    itemId: "run",
    stage: "run",
    status: "done",
    note: stopReason,
    data: { finalStageErrors: finalTsc.stageErrors },
  });
  const events = readEvents(runDir);
  const counts = countsByStatus(events, queue);
  emit(
    `run_finished run=${meta.runId} stop=${stopReason} accepted=${counts.DONE} flagged=${counts.FLAGGED} needs_human=${counts.NEEDS_HUMAN} held_sonar=${counts.HELD_SONAR} pending=${counts.PENDING} stage_errors=${baseline.stageErrors}->${finalTsc.stageErrors}`,
  );

  let report: RunSummary["report"];
  if (options.skipReport !== true) {
    const written = await writeReports(runDir, {
      ...(options.webhookUrl !== undefined ? { webhookUrl: options.webhookUrl } : {}),
    });
    report = { mdPath: written.mdPath, htmlPath: written.htmlPath, webhookSent: written.webhookSent };
    emit(`report_written md=${written.mdPath} html=${written.htmlPath} webhook=${String(written.webhookSent)}`);
  }

  return {
    meta,
    stopReason,
    queued: queue.length,
    accepted: counts.DONE,
    flagged: counts.FLAGGED,
    needsHuman: counts.NEEDS_HUMAN,
    heldSonar: counts.HELD_SONAR,
    pending: counts.PENDING,
    finalStageErrors: finalTsc.stageErrors,
    ...(report !== undefined ? { report } : {}),
  };
}

export function readNightLog(runDir: string): string {
  return readText(join(runDir, "night.log")) ?? "";
}
