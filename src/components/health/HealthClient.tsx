"use client";

import { useState } from "react";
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
