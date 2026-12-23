import type { SonarStatus } from "./types";

/** Minimal HTTP abstraction so the Sonar client can be tested without the network. */
export interface HttpRequest {
  method: "GET" | "POST" | "PATCH";
  headers: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  data: unknown;
}

export type HttpJson = (url: string, request: HttpRequest) => Promise<HttpResponse>;

export const fetchJson: HttpJson = async (url, request) => {
  const response = await fetch(url, {
    method: request.method,
    headers: request.headers,
    ...(request.body !== undefined ? { body: request.body } : {}),
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text === "" ? null : JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
};

export interface SonarCondition {
  metricKey: string;
  status: string;
  actualValue?: string;
  errorThreshold?: string;
}

export interface GateStatus {
  status: SonarStatus;
  conditions: SonarCondition[];
}

export interface SonarProjectArgs {
  hostUrl: string;
  token: string;
  projectKey: string;
  pullRequest?: number;
  branch?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function toSonarStatus(value: string | undefined): SonarStatus {
  if (value === "OK" || value === "ERROR" || value === "WARN" || value === "NONE") return value;
  return "NONE";
}

function parseConditions(data: unknown): SonarCondition[] {
  const record = asRecord(data);
  const projectStatus = asRecord(record.projectStatus);
  const raw = projectStatus.conditions;
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const item = asRecord(entry);
    return {
      metricKey: asString(item.metricKey) ?? "unknown",
      status: asString(item.status) ?? "UNKNOWN",
      ...(asString(item.actualValue) !== undefined ? { actualValue: asString(item.actualValue) as string } : {}),
      ...(asString(item.errorThreshold) !== undefined
        ? { errorThreshold: asString(item.errorThreshold) as string }
        : {}),
    };
  });
}

function buildUrl(hostUrl: string, path: string, params: Record<string, string | undefined>): string {
  const url = new URL(path, hostUrl.endsWith("/") ? hostUrl : `${hostUrl}/`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Read the quality gate for a project, its main branch, or one pull request. */
export async function sonarProjectStatus(args: SonarProjectArgs, http: HttpJson = fetchJson): Promise<GateStatus> {
  const url = buildUrl(args.hostUrl, "/api/qualitygates/project_status", {
    projectKey: args.projectKey,
    ...(args.pullRequest !== undefined ? { pullRequest: String(args.pullRequest) } : {}),
    ...(args.branch !== undefined ? { branch: args.branch } : {}),
  });
  try {
    const response = await http(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${args.token}`, Accept: "application/json" },
    });
    if (response.status < 200 || response.status >= 300) {
      return { status: "UNREACHABLE", conditions: [] };
    }
    const record = asRecord(response.data);
    const projectStatus = asRecord(record.projectStatus);
    return { status: toSonarStatus(asString(projectStatus.status)), conditions: parseConditions(response.data) };
  } catch {
    return { status: "UNREACHABLE", conditions: [] };
  }
}

export interface SonarIssue {
  rule: string;
  message: string;
  component: string;
  line: number;
  severity: string;
}

/** Open issues raised by a pull request analysis, used as feedback for a retry. */
export async function sonarPullRequestIssues(
  args: SonarProjectArgs,
  http: HttpJson = fetchJson,
): Promise<SonarIssue[]> {
  if (args.pullRequest === undefined) return [];
  const url = buildUrl(args.hostUrl, "/api/issues/search", {
    componentKeys: args.projectKey,
    pullRequest: String(args.pullRequest),
    resolved: "false",
    ps: "50",
  });
  try {
    const response = await http(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${args.token}`, Accept: "application/json" },
    });
    if (response.status < 200 || response.status >= 300) return [];
    const issues = asRecord(response.data).issues;
    if (!Array.isArray(issues)) return [];
    return issues.map((entry) => {
      const item = asRecord(entry);
      return {
        rule: asString(item.rule) ?? "unknown",
        message: asString(item.message) ?? "",
        component: asString(item.component) ?? args.projectKey,
        line: typeof item.line === "number" ? item.line : 0,
        severity: asString(item.severity) ?? "INFO",
      };
    });
  } catch {
    return [];
  }
}

export interface WaitForGateArgs extends SonarProjectArgs {
  timeoutMs: number;
  pollMs: number;
  previousAnalysisKey?: string;
  /** When set, the PR gate passes only after Sonar has analyzed exactly this commit SHA. */
  expectedRevision?: string;
  http?: HttpJson;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onPoll?: (status: SonarStatus) => void;
}

export interface WaitForGateResult {
  status: SonarStatus;
  conditions: SonarCondition[];
  elapsedMs: number;
  polls: number;
  analysisKey?: string;
}

export interface SonarAnalysis {
  available: boolean;
  key?: string;
  date?: string;
  revision?: string;
}

/** Read the latest SonarQube Cloud analysis metadata for a pull request (to avoid stale OK reads). */
export async function sonarLatestPrAnalysis(
  args: SonarProjectArgs,
  http: HttpJson = fetchJson,
): Promise<SonarAnalysis> {
  if (args.pullRequest === undefined) return { available: false };
  // `/api/project_analyses/search?pullRequest=` ignores the pullRequest filter on SonarQube Cloud and
  // returns the main-branch analysis, so read the PR's own analyzed commit from the pull-request list.
  const url = buildUrl(args.hostUrl, "/api/project_pull_requests/list", {
    project: args.projectKey,
  });
  try {
    const response = await http(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${args.token}`, Accept: "application/json" },
    });
    if (response.status < 200 || response.status >= 300) return { available: false };
    const pullRequests = asRecord(response.data).pullRequests;
    if (!Array.isArray(pullRequests)) return { available: false };
    const wanted = String(args.pullRequest);
    const entry = pullRequests.map(asRecord).find((item) => asString(item.key) === wanted);
    if (entry === undefined) return { available: false };
    const date = asString(entry.analysisDate);
    const commit = asRecord(entry.commit);
    const revision = asString(commit.sha);
    if (date === undefined || revision === undefined) return { available: false };
    return { available: true, key: `${date}|${revision}`, date, revision };
  } catch {
    return { available: false };
  }
}

/** Open issues already recorded by SonarQube on a specific file (used as context hints). */
export async function sonarFileIssues(
  args: SonarProjectArgs & { file: string },
  http: HttpJson = fetchJson,
): Promise<SonarIssue[]> {
  if (args.token === "" || args.projectKey === "") return [];
  const url = buildUrl(args.hostUrl, "/api/issues/search", {
    componentKeys: `${args.projectKey}:${args.file}`,
    resolved: "false",
    ps: "10",
  });
  try {
    const response = await http(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${args.token}`, Accept: "application/json" },
    });
    if (response.status < 200 || response.status >= 300) return [];
    const issues = asRecord(response.data).issues;
    if (!Array.isArray(issues)) return [];
    return issues.map((entry) => {
      const item = asRecord(entry);
      return {
        rule: asString(item.rule) ?? "unknown",
        message: asString(item.message) ?? "",
        component: asString(item.component) ?? args.projectKey,
        line: typeof item.line === "number" ? item.line : 0,
        severity: asString(item.severity) ?? "INFO",
      };
    });
  } catch {
    return [];
  }
}

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll the pull-request gate until a fresh analysis decides (OK/ERROR/WARN) or the timeout passes. */
export async function waitForPullRequestGate(args: WaitForGateArgs): Promise<WaitForGateResult> {
  const http = args.http ?? fetchJson;
  const sleep = args.sleep ?? realSleep;
  const now = args.now ?? ((): number => Date.now());
  const startedAt = now();
  let polls = 0;
  let sawPending = false;
  let last: GateStatus = { status: "NONE", conditions: [] };
  for (;;) {
    polls += 1;
    last = await sonarProjectStatus(args, http);
    const shouldCheckAnalysis =
      args.pullRequest !== undefined &&
      (args.expectedRevision !== undefined ||
        args.previousAnalysisKey !== undefined ||
        last.status === "OK" ||
        last.status === "ERROR" ||
        last.status === "WARN");
    const analysis = shouldCheckAnalysis ? await sonarLatestPrAnalysis(args, http) : { available: false };
    const isStalePrevious =
      args.expectedRevision !== undefined
        ? !(analysis.available && analysis.revision === args.expectedRevision)
        : args.previousAnalysisKey !== undefined &&
          analysis.available &&
          analysis.key === args.previousAnalysisKey &&
          !sawPending;
    if (last.status === "NONE") sawPending = true;
    const effectiveStatus: SonarStatus = isStalePrevious ? "NONE" : last.status;
    args.onPoll?.(effectiveStatus);
    const elapsedMs = now() - startedAt;
    if (effectiveStatus === "OK" || effectiveStatus === "ERROR" || effectiveStatus === "WARN") {
      return {
        ...last,
        elapsedMs,
        polls,
        ...(analysis.key !== undefined ? { analysisKey: analysis.key } : {}),
      };
    }
    if (elapsedMs >= args.timeoutMs) {
      return {
        status: last.status === "UNREACHABLE" ? "UNREACHABLE" : "TIMEOUT",
        conditions: last.conditions,
        elapsedMs,
        polls,
      };
    }
    await sleep(args.pollMs);
  }
}

export function describeFailedConditions(conditions: SonarCondition[]): string[] {
  return conditions
    .filter((condition) => condition.status === "ERROR")
    .map(
      (condition) =>
        `sonar: ${condition.metricKey} = ${condition.actualValue ?? "n/a"} (needs ${condition.errorThreshold ?? "n/a"})`,
    );
}
