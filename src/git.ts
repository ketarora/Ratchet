import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fetchJson } from "./sonar";
import type { HttpJson } from "./sonar";

export interface GitResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Fixed install locations for git, so the binary is never resolved through a mutable PATH. */
const GIT_CANDIDATES = [
  "/usr/bin/git",
  "/usr/local/bin/git",
  "/bin/git",
  "/opt/homebrew/bin/git",
  "/opt/local/bin/git",
  "/snap/bin/git",
  "C:\\Program Files\\Git\\cmd\\git.exe",
  "C:\\Program Files\\Git\\bin\\git.exe",
  "C:\\Program Files (x86)\\Git\\cmd\\git.exe",
];

let cachedGitBinary: string | null = null;

export function gitBinary(): string {
  if (cachedGitBinary !== null) return cachedGitBinary;
  for (const candidate of GIT_CANDIDATES) {
    if (existsSync(candidate)) {
      cachedGitBinary = candidate;
      return candidate;
    }
  }
  throw new Error("git was not found in a standard install location; install git into one of the standard paths");
}

/** Run git with an argv array (never through a shell). Throws on failure unless allowFail. */
export function git(cwd: string, args: string[], options: { allowFail?: boolean } = {}): GitResult {
  const result = spawnSync(gitBinary(), args, { cwd, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  const output: GitResult = {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
  if (output.status !== 0 && options.allowFail !== true) {
    throw new Error(`git ${args.join(" ")} failed (${output.status}): ${(output.stderr || output.stdout).trim()}`);
  }
  return output;
}

export function parseGitHubRepo(remoteUrl: string): { owner: string; repo: string } | null {
  const url = remoteUrl.trim();
  const https = /^https?:\/\/(?:[^@/]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url);
  if (https !== null) return { owner: https[1] as string, repo: https[2] as string };
  const ssh = /^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url);
  if (ssh !== null) return { owner: ssh[1] as string, repo: ssh[2] as string };
  return null;
}

/** The configured URL of a remote, without `url.<base>.insteadOf` rewrites. */
export function remoteUrl(cwd: string, remote = "origin"): string | null {
  const result = git(cwd, ["config", "--get", `remote.${remote}.url`], { allowFail: true });
  return result.status === 0 ? result.stdout.trim() : null;
}

export function currentHead(cwd: string): string {
  return git(cwd, ["rev-parse", "HEAD"]).stdout.trim();
}

export function currentBranch(cwd: string): string {
  return git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim();
}

export function branchExists(cwd: string, branch: string): boolean {
  return git(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { allowFail: true }).status === 0;
}

/** Check out `branch` if it exists locally, otherwise create it at `base`. */
export function ensureBranch(cwd: string, branch: string, base: string): void {
  if (branchExists(cwd, branch)) {
    git(cwd, ["checkout", "-q", branch]);
  } else {
    git(cwd, ["checkout", "-q", "-b", branch, base]);
  }
}

export function changedFiles(cwd: string): string[] {
  const result = git(cwd, ["status", "--porcelain"]);
  const files: string[] = [];
  for (const line of result.stdout.split("\n")) {
    if (line.trim() === "") continue;
    let path = line.slice(3).trim();
    if (path.includes(" -> ")) path = path.split(" -> ")[1] as string;
    path = path.replace(/^"|"$/g, "");
    files.push(path.replace(/\\/g, "/"));
  }
  return files;
}

export function resetHard(cwd: string, ref = "HEAD"): void {
  git(cwd, ["reset", "-q", "--hard", ref]);
}

export function checkoutFile(cwd: string, file: string): void {
  git(cwd, ["checkout", "--", file]);
}

export function commitFile(
  cwd: string,
  file: string,
  message: string,
): { sha: string; committed: boolean } {
  git(cwd, ["add", "--", file]);
  const staged = git(cwd, ["diff", "--cached", "--quiet"], { allowFail: true });
  if (staged.status === 0) return { sha: currentHead(cwd), committed: false };
  const name = git(cwd, ["config", "user.name"], { allowFail: true }).stdout.trim();
  const email = git(cwd, ["config", "user.email"], { allowFail: true }).stdout.trim();
  const args = [
    "-c",
    `user.name=${name === "" ? "Ratchet Night Shift" : name}`,
    "-c",
    `user.email=${email === "" ? "ratchet@users.noreply.github.com" : email}`,
    "commit",
    "-q",
    "-m",
    message,
  ];
  git(cwd, args);
  return { sha: currentHead(cwd), committed: true };
}

/** True when a commit on `branch` already carries this item's trailer (idempotent side effect). */
export function hasCommitForItem(cwd: string, branch: string, itemId: string): boolean {
  const log = git(cwd, ["log", "--format=%B%x00", branch], { allowFail: true });
  if (log.status !== 0) return false;
  return log.stdout
    .split("\u0000")
    .some((body) => body.split("\n").some((line) => line.trim() === `Ratchet-Item: ${itemId}`));
}

export function commitMessage(itemId: string, receiptId: string, summary: string): string {
  return [
    `ratchet: ${summary}`,
    "",
    `Ratchet-Item: ${itemId}`,
    `Ratchet-Receipt: ${receiptId}`,
    "",
    "Accepted by Ratchet's night shift after Court proofs. Nothing is merged to main by the crew.",
  ].join("\n");
}

function authArgs(cwd: string, token: string | undefined): string[] {
  if (token === undefined || token === "") return [];
  const url = remoteUrl(cwd) ?? "";
  if (!url.startsWith("https://github.com/")) return [];
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`];
}

export function pushBranch(
  cwd: string,
  branch: string,
  options: { force?: boolean; hard?: boolean; token?: string } = {},
): GitResult {
  const args = [...authArgs(cwd, options.token), "push", "-q"];
  if (options.hard === true) args.push("--force");
  else if (options.force === true) args.push("--force-with-lease");
  args.push("origin", branch);
  return git(cwd, args);
}

export function workingDiff(cwd: string, file: string): string {
  return git(cwd, ["diff", "--", file], { allowFail: true }).stdout;
}

/** Full diff of the working tree against an earlier commit, including committed changes. */
export function diffAgainst(cwd: string, ref: string): string {
  return git(cwd, ["diff", ref], { allowFail: true }).stdout;
}

/** Content of a file at a commit, without touching the working tree. */
export function readFileAt(cwd: string, ref: string, file: string): string {
  const result = git(cwd, ["show", `${ref}:${file}`], { allowFail: true });
  return result.status === 0 ? result.stdout : "";
}

/** Every file changed relative to `ref` (tracked or new/untracked), relative to the repo root. */
export function changedFilesVs(cwd: string, ref: string): string[] {
  const diff = git(cwd, ["diff", "--name-only", ref], { allowFail: true }).stdout;
  const untracked = git(cwd, ["ls-files", "--others", "--exclude-standard"], { allowFail: true }).stdout;
  const files = new Set<string>();
  for (const line of [...diff.split("\n"), ...untracked.split("\n")]) {
    const path = line.trim();
    if (path !== "") files.add(path.replace(/\\/g, "/"));
  }
  return [...files].sort((a, b) => a.localeCompare(b));
}

export function logRange(cwd: string, range: string): string {
  return git(cwd, ["log", "--format=%H %s", range], { allowFail: true }).stdout;
}

export interface PullRequestInfo {
  number: number;
  htmlUrl: string;
  created: boolean;
}

export interface EnsurePrArgs {
  token: string;
  owner: string;
  repo: string;
  head: string;
  base: string;
  title: string;
  body: string;
  http?: HttpJson;
}

/** Find the open pull request for `head -> base` or create it; keep its body up to date. */
export async function ensurePullRequest(args: EnsurePrArgs): Promise<PullRequestInfo> {
  const http = args.http ?? fetchJson;
  const apiBase = `https://api.github.com/repos/${args.owner}/${args.repo}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${args.token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "ratchet-night-shift",
  };
  const query = `?state=open&head=${encodeURIComponent(`${args.owner}:${args.head}`)}&base=${encodeURIComponent(args.base)}`;
  const found = await http(`${apiBase}/pulls${query}`, { method: "GET", headers });
  if (found.status < 200 || found.status >= 300) {
    throw new Error(`GitHub pull request lookup failed (${found.status})`);
  }
  const list = Array.isArray(found.data) ? found.data : [];
  if (list.length > 0) {
    const existing = list[0] as { number: number; html_url: string; body?: string | null };
    if ((existing.body ?? "") !== args.body) {
      await http(`${apiBase}/pulls/${existing.number}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ body: args.body }),
      });
    }
    return { number: existing.number, htmlUrl: existing.html_url, created: false };
  }
  const created = await http(`${apiBase}/pulls`, {
    method: "POST",
    headers,
    body: JSON.stringify({ title: args.title, head: args.head, base: args.base, body: args.body }),
  });
  if (created.status < 200 || created.status >= 300) {
    throw new Error(`GitHub pull request creation failed (${created.status})`);
  }
  const data = created.data as { number: number; html_url: string };
  return { number: data.number, htmlUrl: data.html_url, created: true };
}
