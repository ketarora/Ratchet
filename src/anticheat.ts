import type { AddedLine } from "./diff";
import type { CheatFinding } from "./types";

/** Shortcuts that silence a checker instead of fixing the code. Added lines only. */
const CHEAT_RULES: { pattern: string; re: RegExp }[] = [
  { pattern: "as any", re: /\bas\s+any\b/ },
  { pattern: "type any", re: /:\s*any\b/ },
  { pattern: "any[]", re: /\bany\s*\[\s*\]/ },
  { pattern: "Array<any>", re: /\bArray\s*<\s*any\s*>/ },
  { pattern: "Record<..., any>", re: /\bRecord\s*<[^<>]*\bany\b[^<>]*>/ },
  { pattern: "as unknown as", re: /\bas\s+unknown\s+as\b/ },
  { pattern: "@ts-ignore", re: /@ts-ignore/ },
  { pattern: "@ts-expect-error", re: /@ts-expect-error/ },
  { pattern: "@ts-nocheck", re: /@ts-nocheck/ },
  { pattern: "eslint-disable", re: /eslint-disable/ },
  { pattern: "biome-ignore", re: /biome-ignore/ },
  { pattern: "NOSONAR", re: /\bNOSONAR\b/ },
  { pattern: "noinspection", re: /noinspection/ },
  {
    pattern: "skipped test",
    re: /\b(?:it|test|describe)\.(?:skip|only)\s*\(|\b(?:xit|xdescribe|fit|fdescribe)\s*\(/,
  },
];

export function scanAddedLines(added: AddedLine[]): CheatFinding[] {
  const findings: CheatFinding[] = [];
  for (const item of added) {
    for (const rule of CHEAT_RULES) {
      if (rule.re.test(item.text)) {
        findings.push({ pattern: rule.pattern, line: item.line, text: item.text.trim().slice(0, 160) });
      }
    }
  }
  return findings;
}

const FORBIDDEN_PATHS: RegExp[] = [
  /^\.github\//,
  /^\.circleci\//,
  /^\.gitlab\//,
  /^tsconfig[^/]*\.json$/,
  /^sonar-project\.properties$/,
  /^package\.json$/,
  /^package-lock\.json$/,
  /^pnpm-lock\.yaml$/,
  /^yarn\.lock$/,
  /^biome\.json$/,
  /^\.eslintrc/,
  /^eslint\.config\./,
  /^jest\.config\./,
  /^vitest\.config\./,
];

/** True when the file is allowed to be edited by the crew at all. */
export function isAllowedTargetFile(file: string): boolean {
  if (!/\.(?:ts|tsx)$/.test(file)) return false;
  if (/\.d\.ts$/.test(file)) return false;
  if (file.includes("..") || file.startsWith("/") || file.includes("\\")) return false;
  return !FORBIDDEN_PATHS.some((re) => re.test(file));
}

/** P6 scope: only the one target file may differ from HEAD. */
export function scopeProblems(changedFiles: string[], targetFile: string): string[] {
  const problems: string[] = [];
  if (!isAllowedTargetFile(targetFile)) {
    problems.push(`scope: ${targetFile} is not an editable TypeScript source file`);
  }
  const others = changedFiles.filter((file) => file !== targetFile);
  if (others.length > 0) {
    problems.push(`scope: unexpected file changes: ${others.slice(0, 5).join(", ")}`);
  }
  return problems;
}

export function isTestFile(file: string): boolean {
  return /(?:^|\/)(?:__tests__|test|tests|e2e)\//.test(file) || /\.(?:spec|test|e2e-spec)\.tsx?$/.test(file);
}

const ASSERTION_RE = /\b(?:expect|assert(?:\.\w+)?|assertThat)\s*\(/g;

export function assertionCount(source: string): number {
  return [...source.matchAll(ASSERTION_RE)].length;
}

/** A test file may not lose assertions. */
export function removedAssertionsProblem(before: string, after: string, file: string): string | null {
  if (!isTestFile(file)) return null;
  const beforeCount = assertionCount(before);
  const afterCount = assertionCount(after);
  if (afterCount < beforeCount) {
    return `cheat: removed assertions in ${file} (${beforeCount} -> ${afterCount})`;
  }
  return null;
}

/** Count explicit `any` tokens anywhere in a file (rough, monotonic guard only). */
export function countAnyTokens(source: string): number {
  return [...source.matchAll(/\bany\b/g)].length;
}

/** Count suppression markers in a whole file for the baseline report. */
export function countSuppressions(source: string): number {
  return [...source.matchAll(/@ts-ignore|@ts-expect-error|@ts-nocheck|eslint-disable|biome-ignore|NOSONAR|noinspection/g)]
    .length;
}
