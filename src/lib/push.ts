import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { db } from "./db";
import { env } from "./env";

export interface PushMessage { title: string; body: string; url?: string; tag?: string }

let configured = false;
function configure(): boolean {
  if (configured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  setVapidDetails(env.appUrl || "https://mywarmbox.app", pub, priv);
  configured = true;
  return true;
}

/** Send a notification to every phone where the owner enabled notifications. Returns how many got it. */
export async function sendPush(msg: PushMessage): Promise<number> {
  if (!configure()) {
    console.warn("[push] VAPID keys are not set; skipping");
    return 0;
  }
  const { data: subs } = await db().from("push_subscriptions").select("endpoint,p256dh,auth");
  let ok = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(msg),
        { TTL: 60 * 60 * 24, urgency: "high" },
      );
      ok++;
      await db().from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("endpoint", s.endpoint);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint); // phone unsubscribed
      } else {
        console.error("[push] send failed", code, (e as Error).message);
      }
    }
  }));
  return ok;
}
