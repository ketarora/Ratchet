import { readFileSync, existsSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import ts from "typescript";
import { countAnyTokens, countSuppressions, isTestFile } from "./anticheat";
import { isStageErrorCode } from "./tsc";
import type { QueueItem, TscSummary } from "./types";

export function toPosix(path: string): string {
  return path.split(sep).join("/").replace(/\\/g, "/").replace(/^\.\//, "");
}

const RISK_RULES: { signal: string; re: RegExp }[] = [
  { signal: "eval()", re: /\beval\s*\(/ },
  { signal: "new Function()", re: /\bnew\s+Function\s*\(/ },
  { signal: "Proxy", re: /\bnew\s+Proxy\s*\(/ },
  { signal: "Reflect", re: /\bReflect\s*\./ },
  { signal: "with statement", re: /\bwith\s*\(/ },
  { signal: "__proto__", re: /__proto__/ },
  { signal: "Object.defineProperty", re: /\bObject\.defineProperty\s*\(/ },
];

export function riskSignalsFor(source: string): string[] {
  return RISK_RULES.filter((rule) => rule.re.test(source)).map((rule) => rule.signal);
}

/** Files that belong to the target's tsconfig, minus declaration files and build output. */
export function listProjectFiles(targetDir: string, tsconfig = "tsconfig.json"): string[] {
  const configPath = join(targetDir, tsconfig);
  const read = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (read.error !== undefined) {
    throw new Error(`Cannot read ${configPath}: ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, targetDir, undefined, configPath);
  const files: string[] = [];
  for (const fileName of parsed.fileNames) {
    const rel = toPosix(relative(targetDir, fileName));
    if (!/\.(?:ts|tsx)$/.test(rel) || /\.d\.ts$/.test(rel)) continue;
    if (/(?:^|\/)(?:node_modules|dist|coverage|\.git)\//.test(rel)) continue;
    files.push(rel);
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function resolveRelativeImport(fromFile: string, specifier: string, fileSet: Set<string>): string | null {
  if (!specifier.startsWith(".")) return null;
  const dir = fromFile.includes("/") ? fromFile.slice(0, fromFile.lastIndexOf("/")) : "";
  const base = toPosix(join(dir, specifier));
  const stem = base.replace(/\.(?:js|mjs|cjs)$/, "");
  const candidates = [
    base,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.mts`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

/** Direct in-scope imports of a file, from TypeScript's own pre-processor. */
export function fileImports(targetDir: string, file: string, fileSet: Set<string>): string[] {
  let source: string;
  try {
    source = readFileSync(join(targetDir, file), "utf8");
  } catch {
    return [];
  }
  const pre = ts.preProcessFile(source, true, true);
  const imports = new Set<string>();
  for (const imported of pre.importedFiles) {
    const resolved = resolveRelativeImport(file, imported.fileName, fileSet);
    if (resolved !== null && resolved !== file) imports.add(resolved);
  }
  return [...imports].sort((a, b) => a.localeCompare(b));
}

export interface MapperResult {
  files: string[];
  items: QueueItem[];
  explicitAnyInScope: number;
  suppressionsInScope: number;
}

/**
 * Build the work queue from a target repo and a `tsc --noImplicitAny` summary.
 * Only files with stage errors are queued. Order is dependency depth (leaf files first),
 * then error count (biggest first), then path.
 */
export function buildQueue(targetDir: string, tscSummary: TscSummary, tsconfig = "tsconfig.json"): MapperResult {
  const files = listProjectFiles(targetDir, tsconfig);
  const fileSet = new Set(files);
  const imports = new Map<string, string[]>();
  for (const file of files) imports.set(file, fileImports(targetDir, file, fileSet));

  const depthMemo = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (file: string): number => {
    const known = depthMemo.get(file);
    if (known !== undefined) return known;
    if (visiting.has(file)) return 0;
    visiting.add(file);
    let depth = 0;
    for (const dependency of imports.get(file) ?? []) {
      depth = Math.max(depth, 1 + depthOf(dependency));
    }
    visiting.delete(file);
    depthMemo.set(file, depth);
    return depth;
  };

  let explicitAnyInScope = 0;
  let suppressionsInScope = 0;
  for (const file of files) {
    let source = "";
    try {
      source = readFileSync(join(targetDir, file), "utf8");
    } catch {
      source = "";
    }
    explicitAnyInScope += countAnyTokens(source);
    suppressionsInScope += countSuppressions(source);
  }

  const items: QueueItem[] = [];
  for (const [file, count] of Object.entries(tscSummary.perFileStageErrors)) {
    if (count <= 0 || !fileSet.has(file)) continue;
    const source = readFileSync(join(targetDir, file), "utf8");
    const errorLines = tscSummary.errors
      .filter((error) => error.file === file && isStageErrorCode(error.code))
      .map((error) => `L${error.line}: ${error.code} ${error.message}`);
    items.push({
      id: file,
      file,
      stageErrors: count,
      depth: depthOf(file),
      imports: imports.get(file) ?? [],
      errorLines,
      riskSignals: riskSignalsFor(source),
      isTestFile: isTestFile(file),
    });
  }
  items.sort(
    (left, right) =>
      Number(left.isTestFile) - Number(right.isTestFile) ||
      left.depth - right.depth ||
      right.stageErrors - left.stageErrors ||
      left.file.localeCompare(right.file),
  );
  return { files, items, explicitAnyInScope, suppressionsInScope };
}

export function targetExists(targetDir: string): boolean {
  return existsSync(targetDir);
}

export function isWithin(root: string, candidate: string): boolean {
  if (isAbsolute(candidate)) return false;
  const rel = relative(root, join(root, candidate));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}
