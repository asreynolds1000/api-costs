// Site health page: reading the status file, and running the program that writes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHealth } from "../src/lib/health/status.ts";
import { healthRefreshError, healthRescanError, healthRescanning, refreshHealth, rescanHealth } from "../src/lib/health/refresh.ts";

const dir = mkdtempSync(join(tmpdir(), "health-test-"));
const NOW = Date.parse("2026-01-01T12:00:00Z");
const row = { tone: "red", label: "Security", name: "example.com", text: "t", note: "", actions: [{ label: "Open", href: "https://example.com/1" }, { label: "Copy", copy: "x" }] };
const good = { version: 1, generated_at: "2026-01-01T11:30:00Z", groups: { you: [row], handled: [], ok: ["example.org"] }, checks: [{ ok: true, name: "c", note: "n" }], uncovered: [] };
const read = (data: unknown) => {
  const f = join(dir, "s.json");
  writeFileSync(f, typeof data === "string" ? data : JSON.stringify(data));
  return readHealth(NOW, f);
};
const script = (name: string, body: string) => {
  const f = join(dir, name);
  writeFileSync(f, `#!/bin/sh\n${body}\n`);
  chmodSync(f, 0o755);
  return f;
};

test("health: reads a good file and marks it stale after two hours", () => {
  const r = read(good);
  assert.ok(r.state === "ok" && !r.stale && r.status.groups.you[0].actions.length === 2);
  const old = read({ ...good, generated_at: "2026-01-01T09:59:00Z" });
  assert.ok(old.state === "ok" && old.stale);
  const future = read({ ...good, generated_at: "2026-01-01T13:00:00Z" });
  assert.ok(future.state === "ok" && future.stale);
});

test("health: missing, broken, unknown version and non-https links are never shown as healthy", () => {
  assert.equal(readHealth(NOW, join(dir, "none.json")).state, "missing");
  assert.equal(read("{").state, "invalid");
  assert.equal(read({ ...good, version: 2 }).state, "invalid");
  const bad = { ...row, actions: [{ label: "x", href: "javascript:alert(1)" }] };
  assert.equal(read({ ...good, groups: { ...good.groups, you: [bad] } }).state, "invalid");
});

test("health: the program gets PATH and HOME but none of the provider keys", async () => {
  process.env.HEALTH_TEST_KEY = "should-not-pass";
  const out = join(dir, "env.txt");
  await refreshHealth(script("env.sh", `env > "${out}"`));
  const env = readFileSync(out, "utf8");
  assert.equal(healthRefreshError(), null);
  assert.match(env, /^HOME=/m);
  assert.doesNotMatch(env, /HEALTH_TEST_KEY/);
});

test("health: a failure, a missing program and a hang are reported and never throw", async () => {
  await refreshHealth(script("fail.sh", "echo broken >&2; exit 3"));
  assert.match(healthRefreshError() ?? "", /broken/);
  await refreshHealth(join(dir, "not-there"));
  assert.match(healthRefreshError() ?? "", /refresh failed/);
  const late = join(dir, "late.txt");
  await refreshHealth(script("hang.sh", `(sleep 1; echo x > "${late}") & wait`), 200);
  assert.match(healthRefreshError() ?? "", /too long/);
  await new Promise((r) => setTimeout(r, 1300));
  assert.ok(!existsSync(late), "a command it started kept running");
});

test("health: a program that cannot start, or prints a lot, does not block the next refresh", async () => {
  const f = join(dir, "no-shebang");
  writeFileSync(f, "");
  chmodSync(f, 0o755);
  await refreshHealth(f);
  await refreshHealth(join(f, "x"));
  assert.match(healthRefreshError() ?? "", /refresh failed/);
  await refreshHealth(script("loud.sh", "head -c 3000000 /dev/zero; head -c 3000000 /dev/zero >&2"));
  assert.equal(healthRefreshError(), null);
});

test("health: only one refresh runs at a time, and no program means nothing to do", async () => {
  const log = join(dir, "runs.txt");
  const s = script("slow.sh", `echo x >> "${log}"; sleep 0.2`);
  await Promise.all([refreshHealth(s), refreshHealth(s)]);
  assert.equal(readFileSync(log, "utf8"), "x\n");
  await refreshHealth("");
  assert.ok(existsSync(log));
});

test("health: a rescan waits for a running refresh, runs once, and is the only one told to rescan", async () => {
  const out = join(dir, "rescan.txt");
  const f = script("rescan.sh", `echo "[$SITE_HEALTH_RESCAN]" >> "${out}"; sleep 0.2`);
  const plain = refreshHealth(f);
  const both = [rescanHealth(f), rescanHealth(f)];
  assert.ok(healthRescanning());
  await Promise.all([plain, ...both]);
  assert.ok(!healthRescanning());
  assert.equal(readFileSync(out, "utf8"), "[]\n[1]\n");
});

test("health: a file without the pending group still reads", () => {
  const r = read(good);
  assert.ok(r.state === "ok" && r.status.groups.pending.length === 0);
});

test("health: a normal refresh that works does not hide a failed rescan", async () => {
  await rescanHealth(script("rescan-fail.sh", "echo scan broke >&2; exit 1"));
  await refreshHealth(script("fine.sh", "exit 0"));
  assert.match(healthRescanError() ?? "", /scan broke/);
  assert.equal(healthRefreshError(), null);
  await rescanHealth(script("fine.sh", "exit 0"));
  assert.equal(healthRescanError(), null);
});

test("health: a helper that outlives the time limit does not keep the page busy", async () => {
  const f = script("helper.sh", `python3 -c 'import os,time; os.setsid() if os.fork()==0 else os._exit(0); time.sleep(3)'; sleep 9`);
  const start = Date.now();
  await rescanHealth(f, 700);
  assert.ok(Date.now() - start < 2500);
  assert.ok(!healthRescanning());
});
