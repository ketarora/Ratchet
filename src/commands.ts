import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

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

function cmdBinary(): string {
  const root = process.env.SystemRoot ?? "C:\\Windows";
  const candidate = join(root, "System32", "cmd.exe");
  return existsSync(candidate) ? candidate : "C:\\Windows\\System32\\cmd.exe";
}

function hasWinExt(lower: string, exts: readonly string[]): boolean {
  return exts.some((ext) => lower.endsWith(ext));
}

function resolveWin32PathCommand(token: string, env: NodeJS.ProcessEnv): string {
  const lower = token.toLowerCase();
  if (hasWinExt(lower, [".exe", ".cmd", ".bat", ".mjs", ".js", ".cjs"])) {
    return token;
  }
  if (token.includes("\\") || token.includes("/")) {
    for (const ext of [".exe", ".cmd", ".bat"]) {
      if (existsSync(`${token}${ext}`)) return `${token}${ext}`;
    }
    return token;
  }
  const pathVar = env.PATH ?? env.Path ?? "";
  for (const dir of pathVar.split(delimiter)) {
    if (dir === "") continue;
    for (const ext of [".exe", ".cmd", ".bat"]) {
      const full = join(dir, `${token}${ext}`);
      if (existsSync(full)) return full;
    }
  }
  return token === "npm" || token === "npx" ? `${token}.cmd` : token;
}

function needsCmdQuoting(value: string): boolean {
  for (const ch of value) {
    if (ch <= " " || '"&|<>^()'.includes(ch)) return true;
  }
  return false;
}

function quoteWinCmdArg(value: string): string {
  if (value === "") return '""';
  if (!needsCmdQuoting(value)) return value;
  return `"${value.split('"').join('\\"')}"`;
}

function buildSpawnSpec(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): { file: string; argv: string[]; windowsVerbatimArguments?: boolean } {
  if (process.platform !== "win32") {
    return { file: command, argv: args };
  }
  const resolved = resolveWin32PathCommand(command, env);
  const lower = resolved.toLowerCase();
  if (hasWinExt(lower, [".mjs", ".js", ".cjs"])) {
    return { file: process.execPath, argv: [resolved, ...args] };
  }
  if (hasWinExt(lower, [".cmd", ".bat"])) {
    const inner = [quoteWinCmdArg(resolved), ...args.map(quoteWinCmdArg)].join(" ");
    return { file: cmdBinary(), argv: ["/d", "/s", "/c", `"${inner}"`], windowsVerbatimArguments: true };
  }
  return { file: resolved, argv: args };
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
    const env = options.env ?? process.env;
    const spec = buildSpawnSpec(command, args, env);
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(spec.file, spec.argv, {
        cwd: options.cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        ...(spec.windowsVerbatimArguments === true ? { windowsVerbatimArguments: true } : {}),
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
        if (process.platform === "win32" && child.pid !== undefined) {
          const taskkill = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
          spawn(taskkill, ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
        } else {
          child.kill("SIGKILL");
        }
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
