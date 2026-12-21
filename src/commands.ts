import { spawn } from "node:child_process";

export interface CommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  error?: string;
}

const MAX_CAPTURE = 400_000;

export interface CommandOptions {
  cwd: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

/** Split a simple command line into argv, honouring single and double quotes. */
export function splitCommand(command: string): string[] {
  const parts: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match = re.exec(command);
  while (match !== null) {
    parts.push(match[1] ?? match[2] ?? match[3] ?? "");
    match = re.exec(command);
  }
  return parts;
}

function executableFor(token: string): string {
  if (process.platform === "win32" && (token === "npm" || token === "npx")) return `${token}.cmd`;
  return token;
}

function appendCapped(current: string, chunk: string): string {
  if (current.length >= MAX_CAPTURE) return current;
  return (current + chunk).slice(0, MAX_CAPTURE);
}

/** Run a program with an argv array (no shell). Never rejects; failures come back in the result. */
export function runProcess(command: string, args: string[], options: CommandOptions): Promise<CommandResult> {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (exitCode: number | null, error?: string): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve({
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
        timedOut,
        ...(error !== undefined ? { error } : {}),
      });
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(executableFor(command), args, {
        cwd: options.cwd,
        env: options.env ?? process.env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      finish(null, error instanceof Error ? error.message : String(error));
      return;
    }
    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout = appendCapped(stdout, chunk.toString());
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr = appendCapped(stderr, chunk.toString());
    });
    child.on("error", (error: Error) => finish(null, error.message));
    child.on("close", (code) => finish(code));
    const timeoutMs = options.timeoutMs ?? 0;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, timeoutMs);
    }
  });
}

/** Run a quoted command line such as "npm test --silent" in a directory. */
export function runCommandLine(commandLine: string, options: CommandOptions): Promise<CommandResult> {
  const [program = "", ...args] = splitCommand(commandLine);
  if (program === "") {
    return Promise.resolve({
      exitCode: null,
      stdout: "",
      stderr: "",
      durationMs: 0,
      timedOut: false,
      error: "empty command",
    });
  }
  return runProcess(program, args, options);
}
