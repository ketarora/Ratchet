import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAudit } from "../src/audit";
import { readMeta } from "../src/ledger";
import { readReceipts } from "../src/reporter";
import { runNightShift } from "../src/runner";
import { fixtureOptions, fixtureRoots, setupFixtureRepo } from "./helpers/fixture";

const ROOT = join(import.meta.dirname, "..");
const { source: SOURCE, expected: EXPECTED } = fixtureRoots(ROOT);

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("live Omega Analyst (local OpenAI-compatible mock server)", () => {
  it("uses the live model when OMEGA_LIVE_MODEL is set, sends the file content and records the model", async () => {
    const requests: { url: string; body: Record<string, unknown> }[] = [];
    const server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk: Buffer) => {
        raw += chunk.toString();
      });
      req.on("end", () => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = {};
        }
        requests.push({ url: req.url ?? "", body: parsed });
        const content = JSON.stringify({
          plan: "Live plan: annotate a and b with number, paise with number and symbol with string.",
          risk: "LOW",
          verdict: "PROCEED",
          reasons: ["live mock reply"],
        });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl-mock",
            object: "chat.completion",
            created: 1_700_000_000,
            model: "mock-model",
            choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          }),
        );
      });
    });
    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", () => resolveListen()));
    const port = (server.address() as AddressInfo).port;
    const previous = {
      model: process.env.OMEGA_LIVE_MODEL,
      base: process.env.OMEGA_LIVE_BASE_URL,
      key: process.env.OMEGA_LIVE_API_KEY,
    };
    process.env.OMEGA_LIVE_MODEL = "openai-compatible:mock-model";
    process.env.OMEGA_LIVE_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.OMEGA_LIVE_API_KEY = "test-key";
    try {
      const root = mkdtempSync(join(tmpdir(), "ratchet-live-"));
      tempDirs.push(root);
      const work = join(root, "target");
      const runDir = join(root, "run");
      setupFixtureRepo(work, SOURCE);
      const summary = await runNightShift(
        fixtureOptions(work, runDir, EXPECTED, { maxTirionCalls: 1, maxAttempts: 1 }),
      );
      expect(summary.stopReason).toBe("max_tirion_calls");
      expect(summary.accepted).toBe(1);
      expect(summary.heldSonar).toBe(0);
      expect(requests.length).toBe(1);
      const sent = JSON.stringify(requests[0]?.body ?? {});
      expect(sent).toContain("src/money.ts");
      expect(sent).toContain("FILE CONTENT");
      expect(sent).toContain("mock-model");
      expect(requests[0]?.url).toContain("/chat/completions");

      const analysis = JSON.parse(
        readFileSync(join(runDir, "items", "src-money-ts", "a1", "analysis.json"), "utf8"),
      ) as { source: string; plan: string; verdict: string; model?: string };
      expect(analysis.source).toBe("live");
      expect(analysis.plan).toContain("Live plan");
      expect(analysis.verdict).toBe("PROCEED");
      expect(readMeta(runDir)?.analystModel).toBe("openai-compatible:mock-model");
      expect(readReceipts(runDir)[0]?.model).toBe("openai-compatible:mock-model");
      const audit = runAudit(runDir);
      expect(audit.violations).toEqual([]);
    } finally {
      if (previous.model === undefined) delete process.env.OMEGA_LIVE_MODEL;
      else process.env.OMEGA_LIVE_MODEL = previous.model;
      if (previous.base === undefined) delete process.env.OMEGA_LIVE_BASE_URL;
      else process.env.OMEGA_LIVE_BASE_URL = previous.base;
      if (previous.key === undefined) delete process.env.OMEGA_LIVE_API_KEY;
      else process.env.OMEGA_LIVE_API_KEY = previous.key;
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  }, 60_000);
});
