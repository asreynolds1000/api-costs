import Link from "next/link";

const PAGES = [
  { href: "/", label: "AI usage" },
  { href: "/health", label: "Site health" },
];

export function PageTabs({ current }: { current: string }) {
  return (
    <nav aria-label="Pages" className="flex gap-1 rounded-lg border border-card-border p-1 text-sm">
      {PAGES.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={p.href === current ? "page" : undefined}
          className={
            p.href === current
              ? "rounded-md bg-card-border px-3 py-1 font-medium"
              : "rounded-md px-3 py-1 text-muted hover:text-foreground"
          }
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
