import { existsSync } from "node:fs";
import { join } from "node:path";
import { runCommandLine, runProcess } from "./commands";
import { changedFiles, git, parseGitHubRepo, remoteUrl } from "./git";
import { buildQueue } from "./mapper";
import { fetchJson, sonarProjectStatus, type HttpJson } from "./sonar";
import { runTargetTsc } from "./tsc";
import { formatDuration } from "./util";

export interface PreflightCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface PreflightOptions {
  env: NodeJS.ProcessEnv;
  targetDir: string;
  mode: "real" | "fixture";
  testCommand: string;
  testTimeoutMs: number;
  tsconfig?: string;
  http?: HttpJson;
}

export interface PreflightResult {
  ok: boolean;
  checks: PreflightCheck[];
}

function checkNodeVersion(): PreflightCheck {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const ok = major > 22 || (major === 22 && minor >= 18);
  return { name: "node", ok, detail: `Node ${process.versions.node} (needs >= 22.18)` };
}

async function checkSonarProject(
  name: string,
  hostUrl: string,
  token: string,
  projectKey: string,
  http: HttpJson,
): Promise<PreflightCheck> {
  if (token === "" || projectKey === "") {
    return { name, ok: false, detail: "SONAR_TOKEN or project key is missing" };
  }
  const gate = await sonarProjectStatus({ hostUrl, token, projectKey }, http);
  if (gate.status === "UNREACHABLE") {
    return { name, ok: false, detail: `cannot read ${hostUrl} for project ${projectKey}` };
  }
  return { name, ok: true, detail: `${hostUrl} project ${projectKey} reachable; main branch gate: ${gate.status}` };
}

async function checkGitHubToken(token: string, targetDir: string, baseBranch: string, http: HttpJson): Promise<PreflightCheck> {
  const repo = parseGitHubRepo(remoteUrl(targetDir) ?? "");
  if (repo === null) return { name: "github", ok: false, detail: "origin remote is not a GitHub repository" };
  if (token === "") return { name: "github", ok: false, detail: "GITHUB_TOKEN is missing" };
  try {
    const response = await http(`https://api.github.com/repos/${repo.owner}/${repo.repo}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "ratchet" },
    });
    if (response.status < 200 || response.status >= 300) {
      return { name: "github", ok: false, detail: `GitHub API answered ${response.status} for ${repo.owner}/${repo.repo}` };
    }
    const data = response.data as { default_branch?: string; permissions?: { push?: boolean } };
    const push = data.permissions?.push === true;
    const defaultBranch = data.default_branch ?? "?";
    const branchOk = defaultBranch === baseBranch;
    return {
      name: "github",
      ok: push && branchOk,
      detail: `${repo.owner}/${repo.repo} reachable (default branch ${defaultBranch}); push permission: ${String(push)}; base branch ${baseBranch}${branchOk ? "" : ` (set RATCHET_BASE_BRANCH=${defaultBranch})`}`,
    };
  } catch {
    return { name: "github", ok: false, detail: "GitHub API request failed" };
  }
}

/** Check everything a real night run needs before it starts. Makes no edits to the target. */
export async function runPreflight(options: PreflightOptions): Promise<PreflightResult> {
  const env = options.env;
  const http = options.http ?? fetchJson;
  const checks: PreflightCheck[] = [checkNodeVersion()];
  const fixtureMode = options.mode === "fixture";

  const gitOk = existsSync(options.targetDir) && git(options.targetDir, ["rev-parse", "--is-inside-work-tree"], { allowFail: true }).status === 0;
  checks.push({ name: "target", ok: gitOk, detail: gitOk ? `${options.targetDir} is a git repository` : `${options.targetDir} is missing or not a git repository` });
  if (!gitOk) return { ok: false, checks };
  const dirty = changedFiles(options.targetDir);
  checks.push({ name: "clean", ok: dirty.length === 0, detail: dirty.length === 0 ? "working tree is clean" : `uncommitted changes: ${dirty.slice(0, 5).join(", ")}` });

  const tscStart = Date.now();
  const baselineTsc = runTargetTsc(options.targetDir, { flag: false, tsconfig: options.tsconfig });
  const stageTsc = runTargetTsc(options.targetDir, { flag: true, tsconfig: options.tsconfig });
  const queue = buildQueue(options.targetDir, stageTsc, options.tsconfig ?? "tsconfig.json");
  checks.push({
    name: "tsc",
    ok: queue.items.length > 0,
    detail: `${queue.files.length} source files; baseline errors ${baselineTsc.totalErrors}; noImplicitAny errors ${stageTsc.stageErrors} across ${queue.items.length} queued files (${formatDuration(Date.now() - tscStart)})`,
  });

  const testResult = await runCommandLine(options.testCommand, {
    cwd: options.targetDir,
    timeoutMs: options.testTimeoutMs,
  });
  checks.push({
    name: "baseline tests",
    ok: testResult.exitCode === 0,
    detail: `"${options.testCommand}" exited ${String(testResult.exitCode)} in ${formatDuration(testResult.durationMs)}${testResult.timedOut ? " (timed out)" : ""}`,
  });

  if (!fixtureMode) {
    const tirionBin = (env.TIRION_BIN ?? "").trim() || "tirion";
    const version = await runProcess(tirionBin, ["--version"], { cwd: options.targetDir, timeoutMs: 30_000 });
    const versionText = (version.stdout + version.stderr).trim().split("\n")[0] ?? "";
    checks.push({
      name: "tirion",
      ok: version.exitCode === 0,
      detail:
        version.exitCode === 0
          ? `${tirionBin} ${versionText} (run a smoke prompt yourself: ${tirionBin} --prompt "Reply with OK")`
          : `${tirionBin} did not run: ${version.error ?? versionText}`,
    });
    const liveModel = (env.OMEGA_LIVE_MODEL ?? "").trim();
    checks.push({
      name: "omega analyst",
      ok: true,
      detail: liveModel !== "" ? `live model ${liveModel}` : "scripted-analyst (rules-based); set OMEGA_LIVE_MODEL for a live LLM analyst",
    });
    const hostUrl = (env.SONAR_HOST_URL ?? "").trim() || "https://sonarcloud.io";
    const token = (env.SONAR_TOKEN ?? "").trim();
    checks.push(await checkSonarProject("sonar target gate", hostUrl, token, (env.SONAR_TARGET_PROJECT_KEY ?? "").trim(), http));
    checks.push(await checkSonarProject("sonar own project", hostUrl, token, (env.SONAR_PROJECT_KEY ?? "").trim(), http));
    const baseBranch = (env.RATCHET_BASE_BRANCH ?? "").trim() || "main";
    checks.push(await checkGitHubToken((env.GITHUB_TOKEN ?? "").trim(), options.targetDir, baseBranch, http));
    checks.push({
      name: "owner / repo token",
      ok: token !== "" && (env.GITHUB_TOKEN ?? "") !== "",
      detail: "same values as .env.example; keep them out of git",
    });
  } else {
    checks.push({ name: "fixture", ok: true, detail: "FIXTURE/DEMO mode: Tirion, Omega live model and SonarQube are not used" });
  }
  return { ok: checks.every((check) => check.ok), checks };
}

export function formatPreflight(result: PreflightResult): string {
  const lines = result.checks.map(
    (check) => `${check.ok ? "PASS" : "FAIL"}  ${check.name.padEnd(18)} ${check.detail}`,
  );
  lines.push(result.ok ? "preflight: READY" : "preflight: NOT READY — fix the FAIL lines first");
  return lines.join("\n");
}

export function fixturePaths(repoRoot: string): { source: string; expected: string } {
  return {
    source: join(repoRoot, "fixtures", "mini-ts"),
    expected: join(repoRoot, "fixtures", "mini-ts-expected"),
  };
}
