import { dailyReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { notifyOwner } from "@/lib/notify";
import { cronAuthorized } from "@/lib/webhook";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const s = await getSettings();
  if (!s.daily_report) return Response.json({ skipped: true });
  const text = await dailyReport();
  const sent = await notifyOwner(text);
  return Response.json({ sent });
}
