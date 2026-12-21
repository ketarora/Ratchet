import ts from "typescript";
import {
  countAnyTokens,
  scopeProblems,
  scanAddedLines,
  assertionCount,
} from "./anticheat";
import { diffAddedLines } from "./diff";
import type {
  AttemptMetrics,
  CheatFinding,
  CourtVerdict,
  Receipt,
  SonarStatus,
} from "./types";
import { sha256, shortHash } from "./util";

/** A deterministic complexity guard: type annotations never need a new branch. */
export function cyclomaticComplexity(source: string, fileName = "file.ts"): number {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (
      ts.isIfStatement(node) ||
      ts.isConditionalExpression(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCaseClause(node) ||
      ts.isCatchClause(node)
    ) {
      count += 1;
    } else if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    ) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return count;
}

export interface JudgeInput {
  file: string;
  isTestFile: boolean;
  before: string;
  after: string;
  changedFiles: string[];
  emitIdentical: boolean;
  metricsBefore: AttemptMetrics;
  metricsAfter: AttemptMetrics;
  complexityBefore: number;
  complexityAfter: number;
  tests: { baselinePassed: boolean; ran: boolean; passed: boolean; total: number; durationMs: number };
}

export interface JudgeDecision {
  verdict: CourtVerdict | "NEEDS_HUMAN";
  reasons: string[];
  cheat: CheatFinding[];
}

/**
 * The Court's judge: pure code, no model, reproducible from its inputs.
 * P1 ratchet monotonic, P2 emit-equivalence (fact passed in), P3 tests, P4 anti-cheat,
 * P5 complexity guard, P6 scope.
 */
export function judgeChange(input: JudgeInput): JudgeDecision {
  const reasons: string[] = [];
  const cheat = scanAddedLines(diffAddedLines(input.before, input.after));
  if (input.isTestFile && assertionCount(input.after) < assertionCount(input.before)) {
    cheat.push({
      pattern: "removed assertions",
      line: 0,
      text: `${assertionCount(input.before)} -> ${assertionCount(input.after)}`,
    });
  }
  if (input.before === input.after) {
    reasons.push("typist made no change to the file");
  }
  for (const finding of cheat) {
    reasons.push(`cheat: ${finding.pattern} at line ${finding.line}`);
  }
  reasons.push(...scopeProblems(input.changedFiles, input.file));
  if (input.metricsAfter.fileStageErrors >= input.metricsBefore.fileStageErrors) {
    reasons.push(
      `ratchet: ${input.file} stage errors did not decrease (${input.metricsBefore.fileStageErrors} -> ${input.metricsAfter.fileStageErrors})`,
    );
  }
  if (input.metricsAfter.projectStageErrors > input.metricsBefore.projectStageErrors) {
    reasons.push(
      `ratchet: project stage errors increased (${input.metricsBefore.projectStageErrors} -> ${input.metricsAfter.projectStageErrors})`,
    );
  }
  if (input.metricsAfter.explicitAny > input.metricsBefore.explicitAny) {
    reasons.push(
      `ratchet: explicit any count in the file increased (${input.metricsBefore.explicitAny} -> ${input.metricsAfter.explicitAny})`,
    );
  }
  if (input.complexityAfter > input.complexityBefore) {
    reasons.push(`complexity: increased (${input.complexityBefore} -> ${input.complexityAfter})`);
  }
  if (input.tests.ran) {
    if (!input.tests.baselinePassed) {
      reasons.push("tests: baseline suite did not pass before the run");
    } else if (!input.tests.passed) {
      reasons.push("tests: suite failed after the change");
    }
  }
  if (reasons.length > 0) return { verdict: "REJECT", reasons, cheat };
  return {
    verdict: input.emitIdentical ? "ACCEPT_TYPE_ONLY" : "ACCEPT_RUNTIME_FLAGGED",
    reasons: [],
    cheat,
  };
}

export function explicitAnyCount(source: string): number {
  return countAnyTokens(source);
}

export interface ReceiptFacts {
  runId: string;
  itemId: string;
  file: string;
  attempt: number;
  baseSha: string;
  verdict: Receipt["verdict"];
  reasons: string[];
  before: string;
  after: string;
  emitHashBefore: string;
  emitHashAfter: string;
  emitIdentical: boolean;
  metricsBefore: AttemptMetrics;
  metricsAfter: AttemptMetrics;
  complexityBefore: number;
  complexityAfter: number;
  cheat: CheatFinding[];
  tests: Receipt["tests"];
  sonar: Receipt["sonar"];
  typist: Receipt["typist"];
  analyst: Receipt["analyst"];
  model: string;
  patch?: string;
}

/** Deterministic id: the same proof facts always give the same receipt id. */
export function receiptIdFor(facts: ReceiptFacts): string {
  const canonical = {
    runId: facts.runId,
    itemId: facts.itemId,
    file: facts.file,
    attempt: facts.attempt,
    baseSha: facts.baseSha,
    verdict: facts.verdict,
    reasons: facts.reasons,
    beforeHash: sha256(facts.before),
    afterHash: sha256(facts.after),
    emitHashBefore: facts.emitHashBefore,
    emitHashAfter: facts.emitHashAfter,
    emitIdentical: facts.emitIdentical,
    metricsBefore: facts.metricsBefore,
    metricsAfter: facts.metricsAfter,
    complexityBefore: facts.complexityBefore,
    complexityAfter: facts.complexityAfter,
    cheat: facts.cheat,
    tests: {
      baselinePassed: facts.tests.baselinePassed,
      ran: facts.tests.ran,
      passed: facts.tests.passed,
      total: facts.tests.total,
    },
  };
  return shortHash(JSON.stringify(canonical), 16);
}

export function buildReceipt(facts: ReceiptFacts, now: string): Receipt {
  return {
    receiptId: receiptIdFor(facts),
    ts: now,
    runId: facts.runId,
    itemId: facts.itemId,
    file: facts.file,
    attempt: facts.attempt,
    verdict: facts.verdict,
    reasons: facts.reasons,
    beforeHash: sha256(facts.before),
    afterHash: sha256(facts.after),
    emitHashBefore: facts.emitHashBefore,
    emitHashAfter: facts.emitHashAfter,
    emitIdentical: facts.emitIdentical,
    tsc: {
      fileBefore: facts.metricsBefore.fileStageErrors,
      fileAfter: facts.metricsAfter.fileStageErrors,
      projectBefore: facts.metricsBefore.projectStageErrors,
      projectAfter: facts.metricsAfter.projectStageErrors,
    },
    anyCount: { before: facts.metricsBefore.explicitAny, after: facts.metricsAfter.explicitAny },
    complexity: { before: facts.complexityBefore, after: facts.complexityAfter },
    cheat: facts.cheat,
    tests: facts.tests,
    sonar: facts.sonar as { gate: SonarStatus; newIssues: number; pr?: number; url?: string; note?: string },
    typist: facts.typist,
    analyst: facts.analyst,
    model: facts.model,
    baseSha: facts.baseSha,
    ...(facts.patch !== undefined ? { patch: facts.patch } : {}),
  };
}
