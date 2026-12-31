// Runs SITE_HEALTH_CMD, the program that writes the Site health file. It must be one absolute
// path: it is started without a shell, so arguments and "~" are not expanded.
import { spawn } from "node:child_process";

const LIMIT_MS = 3 * 60_000;

// On globalThis: route handlers and instrumentation load separate module copies
type State = { running?: Promise<void>; error: string | null };
const g = globalThis as unknown as { __siteHealth?: State };
const state = () => (g.__siteHealth ??= { error: null });

export const healthRefreshError = () => state().error;

function run(cmd: string, limitMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    // Only PATH and HOME: this process holds provider admin keys the program has no use for.
    const env = { PATH: process.env.PATH, HOME: process.env.HOME } as unknown as NodeJS.ProcessEnv;
    // Detached makes it a group leader, so the time limit also stops anything it started.
    const child = spawn(cmd, [], { env, detached: true, stdio: ["ignore", "ignore", "pipe"] });
    let tail = "";
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        // already gone
      }
    }, limitMs);
    child.stderr.on("data", (d) => (tail = (tail + d).slice(-2000)));
    const done = (error: string | null) => {
      clearTimeout(timer);
      resolve(error);
    };
    child.on("error", (err) => done(`refresh failed: ${err.message}`));
    child.on("close", (code, signal) => {
      if (late) done("refresh took too long and was stopped");
      else if (code === 0) done(null);
      else done(`refresh failed: ${tail.trim().split("\n").pop() || `exit ${code ?? signal}`}`);
    });
  });
}

export function refreshHealth(cmd = process.env.SITE_HEALTH_CMD, limitMs = LIMIT_MS): Promise<void> {
  const s = state();
  if (!cmd) return Promise.resolve();
  if (s.running) return s.running;
  const p = run(cmd, limitMs)
    // spawn throws at once for some bad programs, such as a script with no #! line
    .catch((err) => `refresh failed: ${err instanceof Error ? err.message : String(err)}`)
    .then((error) => {
      s.error = error;
      s.running = undefined;
      if (error) console.error(`[site-health] ${error}`);
    });
  s.running = p;
  return p;
}
