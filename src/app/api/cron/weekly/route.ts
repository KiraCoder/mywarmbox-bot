import { weeklyReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { notifyOwner } from "@/lib/notify";
import { cronAuthorized } from "@/lib/webhook";
import { bishkekDate } from "@/lib/time";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const s = await getSettings();
  if (!s.weekly_report) return Response.json({ skipped: true });
  const day = bishkekDate();
  const sent = await notifyOwner(await weeklyReport(day), { url: `/report?type=weekly&date=${day}`, tag: "weekly" });
  return Response.json({ sent });
}
