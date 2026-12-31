// Runs SITE_HEALTH_CMD, the program that writes the Site health file. It must be one absolute
// path: it is started without a shell, so arguments and "~" are not expanded.
import { execFile } from "node:child_process";

const LIMIT_MS = 3 * 60_000;

// On globalThis: route handlers and instrumentation load separate module copies
type State = { running?: Promise<void>; error: string | null };
const g = globalThis as unknown as { __siteHealth?: State };
const state = () => (g.__siteHealth ??= { error: null });

export const healthRefreshError = () => state().error;

export function refreshHealth(cmd = process.env.SITE_HEALTH_CMD, limitMs = LIMIT_MS): Promise<void> {
  const s = state();
  if (!cmd) return Promise.resolve();
  if (s.running) return s.running;
  s.running = new Promise<void>((resolve) => {
    const done = (error: string | null) => {
      s.error = error;
      s.running = undefined;
      if (error) console.error(`[site-health] ${error}`);
      resolve();
    };
    try {
      // Only PATH and HOME: this process holds provider admin keys the program has no use for.
      const env = { PATH: process.env.PATH, HOME: process.env.HOME } as unknown as NodeJS.ProcessEnv;
      execFile(cmd, [], { env, timeout: limitMs, killSignal: "SIGKILL" }, (err, _out, stderr) =>
        done(err ? (err.killed ? "refresh took too long and was stopped" : `refresh failed: ${stderr.trim().split("\n").pop() || err.message}`) : null)
      );
    } catch (err) {
      done(`refresh failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  return s.running;
}
