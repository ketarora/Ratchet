import { existsSync } from "node:fs";
import { join } from "node:path";
import { InMemoryMemoryStore, type MemorySnapshotBundle } from "@future-agi/omega-memory/stores";
import type { MemoryKind, MemoryRecord } from "@future-agi/omega-memory";
import type { TraceEvent } from "@future-agi/omega-core";
import { setTraceSink, traced } from "@future-agi/omega-sdk";
import ts from "typescript";
import type { QueueItem } from "./types";
import { appendLine, readJson, readText, truncate, writeJson } from "./util";

export const OMEGA_MEMORY_FILE = "omega-memory.json";
export const OMEGA_TRACE_FILE = "omega-traces.jsonl";

export interface MemorySummary {
  total: number;
  semantic: number;
  episodic: number;
  entries: { kind: MemoryKind | "working"; tags: string[]; content: string }[];
}

export interface TraceSummary {
  spanCount: number;
  errorCount: number;
  kinds: Record<string, number>;
}

/**
 * Durable Omega Memory wrapper backed by @future-agi/omega-memory's InMemoryMemoryStore
 * and persisted atomically to <runDir>/omega-memory.json via exportSnapshot/restoreSnapshot.
 * Avoids FileMemoryStore's POSIX symlink lock, which fails with EPERM on standard Windows.
 */
export interface RunMemoryStore {
  filePath: string;
  inner: InMemoryMemoryStore;
  load: () => Promise<void>;
  save: () => Promise<void>;
}

/** Open the run's durable @future-agi/omega-memory store (atomic plain-JSON snapshot). */
export function createRunMemoryStore(runDir: string): RunMemoryStore {
  const filePath = join(runDir, OMEGA_MEMORY_FILE);
  const inner = new InMemoryMemoryStore({
    tenancy: "single-org",
    readLog: false,
  });
  let loaded = false;
  const load = async (): Promise<void> => {
    if (loaded) return;
    loaded = true;
    const bundle = readJson<MemorySnapshotBundle>(filePath);
    if (bundle !== null) {
      try {
        await inner.restoreSnapshot(bundle);
      } catch {
        // Ignore a malformed/incompatible snapshot so a crashed write never stops a resume.
      }
    }
  };
  const save = async (): Promise<void> => {
    const bundle = await inner.exportSnapshot();
    writeJson(filePath, bundle);
  };
  return { filePath, inner, load, save };
}

function cleanSignatureHeader(raw: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const joined = lines.map((line) => line.trim()).filter((line) => line !== "").join(" ");
  const brace = joined.indexOf("{");
  const arrow = joined.indexOf("=>");
  let cut = joined.length;
  if (brace > 0) cut = Math.min(cut, brace);
  if (arrow > 0 && (brace < 0 || arrow < brace)) cut = Math.min(cut, arrow);
  return truncate(joined.slice(0, cut).trim(), 140);
}

function isExportedNode(node: ts.Node): boolean {
  return (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Export) !== 0;
}

/** Extract concise exported type/function signatures from an accepted TypeScript file. */
export function extractExportedSignatures(source: string, fileName: string): string[] {
  if (source.trim() === "") return [];
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const signatures: string[] = [];
  for (const stmt of sourceFile.statements) {
    if (!isExportedNode(stmt)) continue;
    if (
      ts.isInterfaceDeclaration(stmt) ||
      ts.isTypeAliasDeclaration(stmt) ||
      ts.isFunctionDeclaration(stmt) ||
      ts.isClassDeclaration(stmt) ||
      ts.isVariableStatement(stmt)
    ) {
      const header = cleanSignatureHeader(stmt.getText(sourceFile));
      if (header !== "") signatures.push(header);
      if (signatures.length >= 8) break;
    }
  }
  return signatures;
}

function dirTagsFor(file: string): string[] {
  const parts = file.split("/").filter((part) => part !== "");
  return parts.length > 1 ? parts.slice(0, -1) : [];
}

/** Persist accepted type signatures in Omega Memory so downstream parent files can recall them. */
export async function rememberAcceptedChange(
  store: RunMemoryStore,
  runId: string,
  file: string,
  signatures: string[],
  errorsBefore: number,
  errorsAfter: number,
): Promise<MemoryRecord> {
  await store.load();
  const sigText = signatures.length > 0 ? signatures.join(" | ") : "type-only annotations accepted";
  const content = `${file} (${errorsBefore}->${errorsAfter} errors): ${sigText}`;
  const record = await store.inner.put(
    {
      kind: "semantic",
      scope: "workspace",
      workspaceId: runId,
      content,
      tags: ["accepted", file, ...dirTagsFor(file)],
      importance: 0.9,
      metadata: { file, errorsBefore, errorsAfter, signatureCount: signatures.length },
    },
    { deduplicate: true },
  );
  await store.save();
  return record;
}

/** Persist Court/Sonar rejection or safety lessons in Omega Memory for future files. */
export async function rememberLesson(
  store: RunMemoryStore,
  runId: string,
  file: string,
  outcome: string,
  reasons: string[],
): Promise<MemoryRecord> {
  await store.load();
  const detail = reasons.slice(0, 3).map((reason) => truncate(reason, 120)).join("; ") || outcome;
  const content = `${file} [${outcome}]: ${detail}`;
  const record = await store.inner.put(
    {
      kind: "episodic",
      scope: "workspace",
      workspaceId: runId,
      content,
      tags: ["lesson", outcome.toLowerCase(), file, ...dirTagsFor(file)],
      importance: 0.8,
      metadata: { file, outcome },
    },
    { deduplicate: true },
  );
  await store.save();
  return record;
}

/** Recall relevant cross-file signatures and lessons for the current queue item. */
export async function recallContextHints(
  store: RunMemoryStore,
  runId: string,
  item: QueueItem,
): Promise<string[]> {
  await store.load();
  const queryParts = [item.file, ...item.imports, ...dirTagsFor(item.file)];
  const queryText = queryParts.filter((part) => part !== "").join(" ");
  if (queryText === "") return [];
  try {
    const results = await store.inner.search({
      text: queryText,
      scopes: ["workspace"],
      workspaceId: runId,
      limit: 4,
    });
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const hit of results) {
      const kind = hit.record.kind ?? "working";
      const line = `[${kind}] ${truncate(hit.record.content, 200)}`;
      if (!seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
    }
    return lines;
  } catch {
    return [];
  }
}

/** Read a summary of the run's persisted Omega Memory store for reports. */
export async function readMemorySummary(runDir: string): Promise<MemorySummary> {
  const path = join(runDir, OMEGA_MEMORY_FILE);
  if (!existsSync(path)) {
    return { total: 0, semantic: 0, episodic: 0, entries: [] };
  }
  try {
    const store = createRunMemoryStore(runDir);
    await store.load();
    const records = await store.inner.list("workspace");
    const sorted = [...records].sort((a, b) => b.importance - a.importance || a.createdAt.localeCompare(b.createdAt));
    return {
      total: sorted.length,
      semantic: sorted.filter((record) => record.kind === "semantic").length,
      episodic: sorted.filter((record) => record.kind === "episodic").length,
      entries: sorted.slice(0, 20).map((record) => ({
        kind: record.kind ?? "working",
        tags: record.tags,
        content: record.content,
      })),
    };
  } catch {
    return { total: 0, semantic: 0, episodic: 0, entries: [] };
  }
}

/** Install an @future-agi/omega-sdk TraceSink writing spans to runs/omega-traces.jsonl. */
export function installRunTraceSink(runDir: string): () => void {
  const tracePath = join(runDir, OMEGA_TRACE_FILE);
  setTraceSink({
    record(event: TraceEvent): void {
      appendLine(
        tracePath,
        JSON.stringify({
          ts: event.timestamp,
          id: event.id,
          traceId: event.traceId,
          runId: event.runId,
          kind: event.kind,
          data: event.data,
        }),
      );
    },
  });
  return () => {
    setTraceSink(undefined);
  };
}

/** Read Omega SDK trace span totals for the Morning Report. */
export function readTraceSummary(runDir: string): TraceSummary {
  const text = readText(join(runDir, OMEGA_TRACE_FILE));
  if (text === null) return { spanCount: 0, errorCount: 0, kinds: {} };
  let spanCount = 0;
  let errorCount = 0;
  const kinds: Record<string, number> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    try {
      const parsed = JSON.parse(line) as { kind?: unknown; data?: { status?: unknown; error?: unknown } };
      if (typeof parsed.kind !== "string") continue;
      spanCount += 1;
      kinds[parsed.kind] = (kinds[parsed.kind] ?? 0) + 1;
      if (parsed.data?.status === "error" || parsed.data?.error !== undefined) errorCount += 1;
    } catch {
      // Ignore partial lines after kill -9.
    }
  }
  return { spanCount, errorCount, kinds };
}

export { traced };
