/** Shared types for Ratchet. Facts only; no behaviour. */

export type StageName = "noImplicitAny";
export type RunMode = "real" | "fixture";

/** Verdict of the Court (pure code) for one candidate change. */
export type CourtVerdict = "ACCEPT_TYPE_ONLY" | "ACCEPT_RUNTIME_FLAGGED" | "REJECT";

/** Final status of one queued item after the whole pipeline. */
export type FinalStatus = "DONE" | "FLAGGED" | "NEEDS_HUMAN" | "HELD_SONAR";

export type SonarStatus =
  | "OK"
  | "ERROR"
  | "WARN"
  | "NONE"
  | "TIMEOUT"
  | "UNREACHABLE"
  | "SKIPPED_FIXTURE"
  | "DISABLED";

export interface TscError {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

export interface TscSummary {
  exitCode: number;
  totalErrors: number;
  stageErrors: number;
  perFileStageErrors: Record<string, number>;
  errors: TscError[];
}

export interface AttemptMetrics {
  fileStageErrors: number;
  projectStageErrors: number;
  explicitAny: number;
}

export interface CheatFinding {
  pattern: string;
  line: number;
  text: string;
}

export interface QueueItem {
  id: string;
  file: string;
  stageErrors: number;
  depth: number;
  imports: string[];
  errorLines: string[];
  riskSignals: string[];
  isTestFile: boolean;
}

export interface AnalystResult {
  plan: string;
  risk: "LOW" | "MEDIUM" | "HIGH";
  verdict: "PROCEED" | "NEEDS_HUMAN";
  reasons: string[];
  source: "scripted" | "live";
}

export type LedgerStage = "run" | "item" | "attempt" | "analyst" | "typist" | "court" | "gate";

export interface LedgerEvent {
  ts: string;
  runId: string;
  itemId: string;
  stage: LedgerStage;
  attempt: number;
  status: "start" | "done" | "failed" | "skipped" | "needs_human" | "flagged" | "held_sonar" | "resumed";
  idemKey?: string;
  note?: string;
  data?: Record<string, unknown>;
}

export interface PendingNote {
  kind: "skipped" | "missing" | "audit" | "comment";
  text: string;
}

export interface Receipt {
  receiptId: string;
  ts: string;
  runId: string;
  itemId: string;
  file: string;
  attempt: number;
  verdict: CourtVerdict | "NEEDS_HUMAN";
  reasons: string[];
  beforeHash: string;
  afterHash: string;
  emitHashBefore: string;
  emitHashAfter: string;
  emitIdentical: boolean;
  tsc: {
    fileBefore: number;
    fileAfter: number;
    projectBefore: number;
    projectAfter: number;
  };
  anyCount: { before: number; after: number };
  complexity: { before: number; after: number };
  cheat: CheatFinding[];
  tests: { baselinePassed: boolean; ran: boolean; passed: boolean; total: number; durationMs: number };
  sonar: { gate: SonarStatus; newIssues: number; pr?: number; url?: string; analysisKey?: string; note?: string };
  typist: {
    provider: string;
    exitCode: number | null;
    durationMs: number;
    changed: boolean;
    note?: string;
  };
  analyst: { source: string; verdict: string; risk: string };
  model: string;
  baseSha: string;
  patch?: string;
}

export interface RunMeta {
  mode: RunMode;
  runId: string;
  startedAt: string;
  endedAt?: string;
  target: string;
  targetLabel: string;
  stage: StageName;
  maxMinutes: number;
  maxTirionCalls: number;
  maxAttempts: number;
  heartbeatSeconds: number;
  sonarGate: boolean;
  testCommand: string;
  tsconfig: string;
  analystModel: string;
  tirionBin: string;
  baseBranch: string;
  stagingBranch: string;
  completed?: boolean;
}

export interface RunState {
  projectStageErrors: number;
  perFileStageErrors: Record<string, number>;
}

export interface Baseline {
  createdAt: string;
  stage: StageName;
  filesInScope: number;
  queuedFiles: number;
  totalErrors: number;
  stageErrors: number;
  explicitAnyInScope: number;
  suppressionInScope: number;
  testsPassed: boolean;
  testCommand: string;
}
