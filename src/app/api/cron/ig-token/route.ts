import { igRefreshToken } from "@/lib/channels/instagram";
import { cronAuthorized } from "@/lib/webhook";

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  try {
    const r = await igRefreshToken();
    if (r.expires_in == null) return Response.json({ ok: true, skipped: r.skipped });
    return Response.json({ ok: true, expires_in_days: Math.round(r.expires_in / 86400) });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
