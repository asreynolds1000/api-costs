// The Site health page shows a JSON file that some other program writes (see README, "Site
// health"). Nothing about any particular site lives in this repo.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const action = z.union([
  z.object({ label: z.string(), href: z.string().regex(/^https:\/\//), primary: z.boolean().optional() }),
  z.object({ label: z.string(), copy: z.string() }),
]);

const row = z.object({
  tone: z.enum(["red", "amber", "blue"]),
  label: z.string(),
  name: z.string(),
  text: z.string(),
  note: z.string(),
  actions: z.array(action),
});

const schema = z.object({
  version: z.literal(1),
  generated_at: z.iso.datetime(),
  groups: z.object({
    you: z.array(row),
    pending: z.array(row).default([]),
    handled: z.array(row),
    ok: z.array(z.string()),
  }),
  // One prompt that covers every open item
  fix_all: z.string().optional(),
  checks: z.array(z.object({ ok: z.boolean(), name: z.string(), note: z.string() })),
  uncovered: z.array(z.string()),
});

export type HealthRow = z.infer<typeof row>;
export type HealthStatus = z.infer<typeof schema>;
export type HealthRead =
  | { state: "ok"; status: HealthStatus; stale: boolean }
  | { state: "missing" | "invalid" };

// Four missed 30-minute refreshes
const STALE_MS = 2 * 60 * 60_000;

export const healthFile = () =>
  process.env.SITE_HEALTH_FILE || join(homedir(), ".local/state/site-health/status.json");

export function readHealth(now: number, file = healthFile()): HealthRead {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return { state: "missing" };
  }
  try {
    const status = schema.parse(JSON.parse(text));
    const age = now - Date.parse(status.generated_at);
    // A date in the future means a wrong clock, so its age is unknown
    return { state: "ok", status, stale: age > STALE_MS || age < -5 * 60_000 };
  } catch {
    return { state: "invalid" };
  }
}
