import { join } from "node:path";
import ts from "typescript";
import { sha256 } from "./util";

/** Trim trailing whitespace per line and outer blank lines, so formatting-only edits compare equal. */
export function normalizeEmitted(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/^\n+/, "")
    .replace(/\n+$/, "");
}

/** Like loadCompilerOptions, but falls back to empty options instead of throwing. */
export function safeLoadCompilerOptions(projectDir: string, tsconfig = "tsconfig.json"): ts.CompilerOptions {
  try {
    return loadCompilerOptions(projectDir, tsconfig);
  } catch {
    return {};
  }
}

/** Extract the compiler options from a tsconfig (handles `extends`, comments and references). */
export function loadCompilerOptions(projectDir: string, tsconfig = "tsconfig.json"): ts.CompilerOptions {
  const configPath = join(projectDir, tsconfig);
  const read = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (read.error !== undefined) {
    throw new Error(`Cannot read ${configPath}: ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`);
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, projectDir, undefined, configPath);
  return parsed.options;
}

/** Emit one file as JavaScript with the project's own compiler options, types erased. */
export function emitJavaScript(source: string, fileName: string, options: ts.CompilerOptions): string {
  const emitOptions: ts.CompilerOptions = {
    ...options,
    noEmit: false,
    declaration: false,
    declarationMap: false,
    emitDeclarationOnly: false,
    sourceMap: false,
    inlineSourceMap: false,
    inlineSources: false,
    removeComments: true,
    outDir: undefined,
    rootDir: undefined,
    outFile: undefined,
    composite: false,
    incremental: false,
    tsBuildInfoFile: undefined,
  };
  const result = ts.transpileModule(source, {
    compilerOptions: emitOptions,
    fileName,
    reportDiagnostics: false,
  });
  return normalizeEmitted(result.outputText);
}

export interface EmitComparison {
  beforeJs: string;
  afterJs: string;
  beforeHash: string;
  afterHash: string;
  identical: boolean;
}

/** Proof by erasure: if both versions emit the same JavaScript, the edit is type-only. */
export function compareEmit(
  before: string,
  after: string,
  fileName: string,
  options: ts.CompilerOptions,
): EmitComparison {
  const beforeJs = emitJavaScript(before, fileName, options);
  const afterJs = emitJavaScript(after, fileName, options);
  const beforeHash = sha256(beforeJs);
  const afterHash = sha256(afterJs);
  return { beforeJs, afterJs, beforeHash, afterHash, identical: beforeHash === afterHash };
}
