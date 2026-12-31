import { NextResponse } from "next/server";
import { rescanHealth } from "@/lib/health/refresh";

// Starts a rescan and does not wait for it: a scan can take minutes. The page polls for the result.
export async function POST() {
  if (!process.env.SITE_HEALTH_CMD) return NextResponse.json({ error: "SITE_HEALTH_CMD is not set" }, { status: 409 });
  void rescanHealth();
  return NextResponse.json({ started: true }, { status: 202 });
}
