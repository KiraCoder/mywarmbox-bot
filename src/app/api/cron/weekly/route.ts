import { weeklyReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { notifyOwner } from "@/lib/notify";
import { cronAuthorized } from "@/lib/webhook";

export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const s = await getSettings();
  if (!s.weekly_report) return Response.json({ skipped: true });
  const sent = await notifyOwner(await weeklyReport());
  return Response.json({ sent });
}
