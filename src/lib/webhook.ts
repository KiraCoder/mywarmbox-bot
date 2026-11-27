import "server-only";
import { env } from "./env";

/** Meta's one-time "is this your server?" check when you add the webhook URL. */
export function verifyChallenge(req: Request): Response {
  const u = new URL(req.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === env.metaVerifyToken) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Cron endpoints are called by Vercel with "Authorization: Bearer $CRON_SECRET". */
export function cronAuthorized(req: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return process.env.NODE_ENV !== "production";
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
