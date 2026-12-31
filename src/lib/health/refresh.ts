// Runs SITE_HEALTH_CMD, the program that writes the Site health file. It must be one absolute
// path: it is started without a shell, so arguments and "~" are not expanded.
import { spawn } from "node:child_process";

const LIMIT_MS = 3 * 60_000;
const RESCAN_LIMIT_MS = 15 * 60_000;

// On globalThis: route handlers and instrumentation load separate module copies
type State = { running?: Promise<void>; rescan?: Promise<void>; error: string | null; rescanError?: string | null };
const g = globalThis as unknown as { __siteHealth?: State };
const state = () => (g.__siteHealth ??= { error: null });

export const healthRefreshError = () => state().error;
// Kept apart from error, so a normal refresh that works does not hide a failed rescan
export const healthRescanError = () => state().rescanError ?? null;
export const healthRescanning = () => state().rescan !== undefined;

function run(cmd: string, limitMs: number, rescan: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    // Only PATH and HOME: this process holds provider admin keys the program has no use for.
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, ...(rescan && { SITE_HEALTH_RESCAN: "1" }) } as unknown as NodeJS.ProcessEnv;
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
    // On a timeout, do not wait for "close": a leftover helper could hold the pipe open for ever
    child.on("exit", () => {
      if (!late) return;
      child.stderr.destroy();
      done("refresh took too long and was stopped");
    });
    child.on("close", (code, signal) => {
      if (late) return;
      if (code === 0) done(null);
      else done(`refresh failed: ${tail.trim().split("\n").pop() || `exit ${code ?? signal}`}`);
    });
  });
}

export function refreshHealth(cmd = process.env.SITE_HEALTH_CMD, limitMs = LIMIT_MS, rescan = false): Promise<void> {
  const s = state();
  if (!cmd) return Promise.resolve();
  if (s.running) return s.running;
  const p = run(cmd, limitMs, rescan)
    // spawn throws at once for some bad programs, such as a script with no #! line
    .catch((err) => `refresh failed: ${err instanceof Error ? err.message : String(err)}`)
    .then((error) => {
      if (rescan) s.rescanError = error;
      else s.error = error;
      s.running = undefined;
      if (error) console.error(`[site-health] ${error}`);
    });
  s.running = p;
  return p;
}

// The Refresh button: the same program, told to run its slow scans too. A normal refresh that is
// already running finishes first, because it would not include them.
export function rescanHealth(cmd = process.env.SITE_HEALTH_CMD, limitMs = RESCAN_LIMIT_MS): Promise<void> {
  const s = state();
  if (!cmd) return Promise.resolve();
  return (s.rescan ??= (async () => {
    try {
      while (s.running) await s.running;
      await refreshHealth(cmd, limitMs, true);
    } finally {
      s.rescan = undefined;
    }
  })());
}
