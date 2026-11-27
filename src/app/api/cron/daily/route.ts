import { dailyReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { notifyOwner } from "@/lib/notify";
import { cronAuthorized } from "@/lib/webhook";
import { bishkekDate } from "@/lib/time";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const s = await getSettings();
  if (!s.daily_report) return Response.json({ skipped: true });
  const day = bishkekDate();
  const text = await dailyReport(day);
  const sent = await notifyOwner(text, { url: `/report?type=daily&date=${day}`, tag: "daily" });
  return Response.json({ sent });
}
