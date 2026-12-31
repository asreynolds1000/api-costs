"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";

export function AutoRefresh({ renderedAt }: { renderedAt: number }) {
  useAutoRefresh(renderedAt);
  return null;
}

export function CopyButton({ label, text, className }: { label: string; text: string; className: string }) {
  const [shown, setShown] = useState(label);
  const say = (s: string) => {
    setShown(s);
    setTimeout(() => setShown(label), 1500);
  };
  return (
    <button
      type="button"
      className={className}
      onClick={() => navigator.clipboard.writeText(text).then(() => say("Copied"), () => say("Copy failed"))}
    >
      <span aria-live="polite">{shown}</span>
    </button>
  );
}

const POLL_MS = 4000;

// Starts a rescan and returns at once; the page then polls until the server says it is done.
export function RefreshButton({ rescanning, className }: { rescanning: boolean; className: string }) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();
  const busy = starting || rescanning;

  useEffect(() => {
    if (!rescanning) return;
    const timer = setInterval(async () => {
      const r = await fetch("/api/health/rescan", { cache: "no-store" }).then((res) => (res.ok ? res.json() : null), () => null);
      if (r?.rescanning === false) startTransition(() => router.refresh());
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [rescanning, router]);

  async function start() {
    if (busy) return;
    setStarting(true);
    const ok = await fetch("/api/health/rescan", { method: "POST" }).then((r) => r.ok, () => false);
    setFailed(!ok);
    if (!ok) return setStarting(false); // refreshing now would replace the page with an error page
    startTransition(() => {
      router.refresh();
      setStarting(false);
    });
  }

  return (
    <button type="button" className={className} onClick={start} aria-disabled={busy}>
      <span aria-live="polite">{busy ? "Checking everything…" : failed ? "Could not start. Try again" : "Refresh"}</span>
    </button>
  );
}
