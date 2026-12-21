import { fixtureOptions } from "./fixture";
import { runNightShift } from "../../src/runner";

/** Child process entry: run the fixture shift with a slow scripted typist so a parent can kill it. */
const env = process.env;
await runNightShift(
  fixtureOptions(env.FIXTURE_TARGET as string, env.FIXTURE_RUN as string, env.FIXTURE_EXPECTED as string, {
    fixture: { expectedDir: env.FIXTURE_EXPECTED as string, slowMs: Number(env.FIXTURE_SLOW_MS ?? "4000") },
    heartbeatSeconds: 2,
    log: () => {},
  }),
);
