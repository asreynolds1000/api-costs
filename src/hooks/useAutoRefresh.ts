"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

// Re-render from the server (router.refresh keeps client state such as the range and filter).
const PAGE_REFRESH_MS = 2 * 60 * 1000;

// Refresh every PAGE_REFRESH_MS while visible, and right away when the tab comes back after
// being away longer than that. Hidden tabs don't poll.
export function useAutoRefresh(renderedAt: number) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  useEffect(() => {
    const refresh = () => startTransition(() => router.refresh());
    const due = () => Date.now() - renderedAt >= PAGE_REFRESH_MS;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, PAGE_REFRESH_MS);
    const onReturn = () => {
      if (document.visibilityState === "visible" && due()) refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [router, renderedAt]);
}
