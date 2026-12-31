import type { Metadata } from "next";
import { PageTabs } from "@/components/PageTabs";
import { AutoRefresh, CopyButton, RefreshButton } from "@/components/health/HealthClient";
import { formatRelativeTime } from "@/lib/format";
import { healthRefreshError, healthRescanError, healthRescanning } from "@/lib/health/refresh";
import { readHealth, type HealthRow, type HealthStatus } from "@/lib/health/status";

export const metadata: Metadata = { title: "Site health" };
export const dynamic = "force-dynamic";

const ICONS = {
  red: { color: "text-critical", path: "M9 1.8 17 16H1ZM9 7v4M9 13.4v.2" },
  amber: { color: "text-warning", path: "M9 1.8a7.2 7.2 0 1 1 0 14.4A7.2 7.2 0 0 1 9 1.8ZM9 5v5M9 12.6v.2" },
  blue: { color: "text-accent-blue", path: "M15.5 9A6.5 6.5 0 1 1 13 3.9M13.4 1.4v3h-3" },
  green: { color: "text-accent-green", path: "M9 1.8a7.2 7.2 0 1 1 0 14.4A7.2 7.2 0 0 1 9 1.8ZM5.8 9.2l2.3 2.3 4.2-4.6" },
  old: { color: "text-muted", path: "M9 1.8a7.2 7.2 0 1 1 0 14.4A7.2 7.2 0 0 1 9 1.8ZM9 5v4.2l2.8 1.6" },
};

function Icon({ tone }: { tone: keyof typeof ICONS }) {
  return (
    <svg
      viewBox="0 0 18 18"
      className={`size-[18px] flex-none ${ICONS[tone].color}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[tone].path} />
    </svg>
  );
}

const BUTTON = "inline-flex min-h-9 items-center whitespace-nowrap rounded-lg border px-3.5 text-sm font-medium cursor-pointer";
const PLAIN = `${BUTTON} border-[#6b6d80] hover:border-foreground`;
const PRIMARY = `${BUTTON} border-foreground bg-foreground text-background hover:opacity-90`;

function Row({ row }: { row: HealthRow }) {
  return (
    <li className="grid items-center gap-x-5 gap-y-2 border-t border-card-border px-5 py-4 first:border-t-0 lg:grid-cols-[150px_230px_minmax(0,1fr)_auto]">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon tone={row.tone} />
        {row.label}
      </span>
      <b className="min-w-0 font-semibold wrap-anywhere">{row.name}</b>
      <div className="min-w-0">
        <p className="text-pretty">{row.text}</p>
        {row.note && <p className="text-pretty text-sm text-muted">{row.note}</p>}
      </div>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {row.actions.map((a) =>
          "href" in a ? (
            <a key={a.label} href={a.href} target="_blank" rel="noreferrer" className={a.primary ? PRIMARY : PLAIN}>
              {a.label}
            </a>
          ) : (
            <CopyButton key={a.label} label={a.label} text={a.copy} className={PLAIN} />
          )
        )}
      </div>
    </li>
  );
}

type SectionProps = { id?: string; title: string; about: string; action?: React.ReactNode; children: React.ReactNode };

function Section({ id, title, about, action, children }: SectionProps) {
  return (
    <section id={id} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-muted">{about}</p>
          {action}
        </div>
      </div>
      {children}
    </section>
  );
}

const CARD = "rounded-2xl border border-card-border bg-card";

function Rows({ rows, empty }: { rows: HealthRow[]; empty: string }) {
  if (rows.length === 0) return <p className={`${CARD} px-5 py-4 text-muted`}>{empty}</p>;
  return <ul className={CARD}>{rows.map((r) => <Row key={`${r.name}|${r.label}`} row={r} />)}</ul>;
}

function Groups({ status, stale }: { status: HealthStatus; stale: boolean }) {
  const { you, pending, handled, ok } = status.groups;
  // Old results are history, so nothing in them gets a green check
  const good = stale ? "old" : "green";
  const worst = you.some((r) => r.tone === "red") ? "red" : you.length ? "amber" : good;
  const okLabel = stale ? "Healthy at last update" : "Healthy";
  const tiles = [
    { id: "you", tone: worst, count: you.length, label: "Needs you", about: "Waits until you act" },
    { id: "pending", tone: pending.length ? "blue" : good, count: pending.length, label: "Pending", about: "Under way or waiting" },
    { id: "handled", tone: "blue", count: handled.length, label: "Being handled", about: "Clears without anyone" },
    { id: "ok", tone: good, count: ok.length, label: okLabel, about: stale ? "Not checked since" : "No serious problems found" },
  ] as const;
  return (
    <>
      <nav aria-label="Summary" className={`grid grid-cols-4 ${CARD}`}>
        {tiles.map((t) => (
          <a key={t.id} href={`#${t.id}`} className="group border-l border-card-border px-6 py-5 first:border-l-0">
            <span className="mb-2 block font-display text-5xl font-semibold leading-none">{t.count}</span>
            <span className="flex items-center gap-2 font-semibold group-hover:underline">
              <Icon tone={t.tone} />
              {t.label}
            </span>
            <span className="text-sm text-muted">{t.about}</span>
          </a>
        ))}
      </nav>
      <Section
        id="you"
        title="Needs you"
        about="Most urgent first. A site appears once, under its most urgent item."
        action={status.fix_all && !stale && <CopyButton label="Copy prompt to fix everything" text={status.fix_all} className={PLAIN} />}
      >
        <Rows rows={you} empty={stale ? "Nothing needed you at the last update." : "Nothing needs you right now."} />
      </Section>
      <Section id="pending" title="Pending" about="Being worked on, on hold, or waiting for another project’s fix.">
        <Rows rows={pending} empty="Nothing is pending." />
      </Section>
      <Section id="handled" title="Being handled" about="Clears by itself. Nobody has to do anything.">
        <Rows rows={handled} empty="Nothing in progress." />
      </Section>
      <Section id="ok" title={okLabel} about="Site loads, and the last scan found no serious security problem in its live code.">
        <ul className={`grid gap-x-7 px-5 py-2 sm:grid-cols-2 lg:grid-cols-3 ${CARD}`}>
          {ok.map((name) => (
            <li key={name} className="flex min-w-0 items-center gap-2.5 py-2">
              <Icon tone={good} />
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </li>
          ))}
        </ul>
        {status.uncovered.length > 0 && (
          <p className="text-pretty text-sm text-muted">Not watched: {status.uncovered.join(", ")}.</p>
        )}
      </Section>
      <Section title="Nightly checks" about="If a check stops running or misses a site, it says so here.">
        <ul className={`grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-4 ${CARD}`}>
          {status.checks.map((c) => (
            <li key={c.name}>
              <b className="flex items-center gap-2 font-semibold">
                <Icon tone={c.ok ? good : "amber"} />
                {c.name}
              </b>
              <p className="text-pretty text-sm text-muted">{c.note}</p>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

export default function HealthPage() {
  // eslint-disable-next-line react-hooks/purity -- server component, runs once per request
  const now = Date.now();
  const read = readHealth(now);
  const error = healthRefreshError();
  const rescanError = healthRescanning() ? null : healthRescanError();
  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
      <AutoRefresh renderedAt={now} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Site health</h1>
          <PageTabs current="/health" />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {read.state === "ok" && (
            <p className={`text-sm ${read.stale || error ? "text-warning" : "text-muted"}`}>
              {read.stale ? "Out of date. Last updated " : error ? "The last refresh failed. Last updated " : "Updated "}
              {formatRelativeTime(read.status.generated_at, now)}
            </p>
          )}
          {process.env.SITE_HEALTH_CMD && <RefreshButton rescanning={healthRescanning()} className={PLAIN} />}
        </div>
      </header>
      {read.state === "ok" ? (
        <>
          {read.stale && (
            <p className={`flex items-center gap-2.5 px-5 py-4 ${CARD}`}>
              <Icon tone="amber" />
              These results are out of date. The program that writes them has stopped, or its clock is wrong.
              {error && ` Last error: ${error}.`}
            </p>
          )}
          {rescanError && (
            <p className={`flex items-center gap-2.5 px-5 py-4 ${CARD}`}>
              <Icon tone="amber" />
              The last full check did not finish, so the security results may be older. {rescanError}.
            </p>
          )}
          <Groups status={read.status} stale={read.stale} />
        </>
      ) : (
        <p className={`${CARD} px-5 py-4`}>
          {read.state === "missing"
            ? "There is no health data yet. See “Site health” in the README to set it up."
            : "The health data could not be read. The program that writes it may have changed."}
          {error && ` Last error: ${error}.`}
        </p>
      )}
    </main>
  );
}
