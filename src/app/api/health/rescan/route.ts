import { NextResponse } from "next/server";
import { healthRescanning, rescanHealth } from "@/lib/health/refresh";

export const dynamic = "force-dynamic";

// The page polls this instead of re-rendering, so a server restart does not break an open tab.
export function GET() {
  return NextResponse.json({ rescanning: healthRescanning() });
}

// Starts a rescan and does not wait for it: a scan can take minutes. Browsers set Sec-Fetch-Site
// themselves, so another website cannot start one.
export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return NextResponse.json({ error: "Use the Refresh button" }, { status: 403 });
  }
  if (!process.env.SITE_HEALTH_CMD) return NextResponse.json({ error: "SITE_HEALTH_CMD is not set" }, { status: 409 });
  void rescanHealth();
  return NextResponse.json({ started: true }, { status: 202 });
}
