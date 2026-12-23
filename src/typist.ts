import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { runProcess } from "./commands";
import { currentHead } from "./git";
import type { AnalystResult, QueueItem } from "./types";
import { atomicWrite, slug, truncate } from "./util";

export interface TypistPromptInput {
  item: QueueItem;
  worktree: string;
  analysis: AnalystResult;
  attempt: number;
  retryReasons: string[];
  memoryHints?: string[];
  sonarHints?: string[];
}

/** The instructions handed to Tirion. It may edit exactly one file. */
export function buildTypistPrompt(input: TypistPromptInput): string {
  const { item } = input;
  const lines = [
    "You are the Typist of Ratchet's night shift. Make ONE small, type-only change to ONE file.",
    "",
    `Repository: ${input.worktree}`,
    `Edit exactly this file: ${item.file}`,
    "Do not edit, create or delete any other file.",
    "Do not run git commands, do not commit, do not push, do not change tsconfig, package.json or CI files.",
    "",
    "Goal: remove the TypeScript noImplicitAny errors listed below by adding explicit, correct type annotations.",
    "Keep runtime behaviour identical: annotations are erased when TypeScript compiles, so the emitted JavaScript must stay the same.",
    "Add no new branches or runtime checks. Do not add new dependencies.",
    "Work fast: read only the target file and at most one imported type file if you must. Do not run npm test, tsc, builds, installs, or git. Do not explore the rest of the repository. Apply one small edit and finish.",
    "If the errors cannot be fixed by type-only annotations, make no change and reply with the reason.",
    "",
    "Forbidden in your change (the Court rejects all of these):",
    "- the word `any` in any type position (`: any`, `as any`, `any[]`, `Array<any>`, `Record<..., any>`)",
    "- `as unknown as` casts",
    "- @ts-ignore, @ts-expect-error, @ts-nocheck, eslint-disable, biome-ignore, NOSONAR, noinspection",
    "- skipping, deleting or weakening tests or assertions",
    "",
    `Analyst plan: ${input.analysis.plan}`,
    "",
    `TypeScript errors (verbatim, most relevant first):`,
    ...item.errorLines.slice(0, 60).map((line) => `- ${line}`),
    "",
  ];
  if ((input.memoryHints?.length ?? 0) > 0) {
    lines.push("Project context from Omega Memory (earlier accepted files and lessons):");
    lines.push(...(input.memoryHints ?? []).map((hint) => `- ${hint}`));
    lines.push("");
  }
  if ((input.sonarHints?.length ?? 0) > 0) {
    lines.push("Existing SonarQube issues on this file (keep these clean, do not introduce new ones):");
    lines.push(...(input.sonarHints ?? []).map((hint) => `- ${hint}`));
    lines.push("");
  }
  if (input.retryReasons.length > 0) {
    lines.push("Your previous attempt was REJECTED by the Court. Fix these reasons in this attempt:");
    lines.push(...input.retryReasons.map((reason) => `- ${reason}`));
    lines.push("");
  }
  lines.push(
    "Make the smallest edit that removes the errors. Prefer explicit interfaces, type aliases and parameter types over changes to logic.",
    "When done, reply with a short summary of what you changed and why.",
  );
  return lines.join("\n");
}

export interface TypistResult {
  provider: "tirion" | "fixture";
  exitCode: number | null;
  durationMs: number;
  changed: boolean;
  timedOut: boolean;
  note?: string;
  stdoutLog?: string;
  stderrLog?: string;
}

export interface RunTirionArgs {
  worktree: string;
  file: string;
  prompt: string;
  runDir: string;
  attempt: number;
  timeoutMs: number;
  tirionBin?: string;
  extraArgs?: string[];
}

export function tirionArgs(worktree: string, promptPath: string, extraArgs: string[] = []): string[] {
  return [
    "--cd",
    worktree,
    "--prompt",
    `@${promptPath}`,
    "--mode",
    "build",
    "--access",
    "workspace",
    "--prompt-permission-mode",
    "allow-and-record",
    "--format",
    "result-json",
    "--ephemeral",
    ...extraArgs,
  ];
}

/** Run Tirion headlessly and report whether the file changed. Tirion is the only editor here. */
export async function runTirionTypist(args: RunTirionArgs): Promise<TypistResult> {
  const target = join(args.worktree, args.file);
  const before = existsSync(target) ? readFileSync(target, "utf8") : "";
  const base = slug(args.file);
  const promptPath = resolve(args.runDir, "prompts", `${base}-a${args.attempt}.md`);
  atomicWrite(promptPath, args.prompt);
  const headBefore = currentHead(args.worktree);
  const result = await runProcess(args.tirionBin ?? "tirion", tirionArgs(args.worktree, promptPath, args.extraArgs), {
    cwd: args.worktree,
    timeoutMs: args.timeoutMs,
  });
  const stdoutLog = join(args.runDir, "tirion", `${base}-a${args.attempt}.stdout.log`);
  const stderrLog = join(args.runDir, "tirion", `${base}-a${args.attempt}.stderr.log`);
  atomicWrite(stdoutLog, truncate(result.stdout, 200_000));
  atomicWrite(stderrLog, truncate(result.stderr, 200_000));
  const headAfter = currentHead(args.worktree);
  const after = existsSync(target) ? readFileSync(target, "utf8") : "";
  const notes: string[] = [];
  if (result.timedOut) notes.push(`tirion timed out after ${args.timeoutMs}ms`);
  if (result.error !== undefined) notes.push(`tirion could not start: ${result.error}`);
  if (result.exitCode !== 0 && !result.timedOut && result.error === undefined) {
    notes.push(`tirion exited ${String(result.exitCode)}`);
  }
  if (headAfter !== headBefore) notes.push("tirion changed git HEAD (forbidden)");
  return {
    provider: "tirion",
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    changed: before !== after,
    timedOut: result.timedOut,
    ...(notes.length > 0 ? { note: notes.join("; ") } : {}),
    stdoutLog,
    stderrLog,
  };
}

export interface FixtureTypistArgs {
  worktree: string;
  file: string;
  expectedDir: string;
  slowMs?: number;
}

/** FIXTURE/DEMO ONLY: copy a scripted "expected" file, standing in for a model. */
export async function runFixtureTypist(args: FixtureTypistArgs): Promise<TypistResult> {
  const startedAt = Date.now();
  if ((args.slowMs ?? 0) > 0) await new Promise((resolveSleep) => setTimeout(resolveSleep, args.slowMs));
  const source = join(args.expectedDir, args.file);
  if (!existsSync(source)) {
    return { provider: "fixture", exitCode: 0, durationMs: Date.now() - startedAt, changed: false, timedOut: false, note: "fixture: no scripted edit for this file" };
  }
  atomicWrite(join(args.worktree, args.file), readFileSync(source, "utf8"));
  return { provider: "fixture", exitCode: 0, durationMs: Date.now() - startedAt, changed: true, timedOut: false };
}
