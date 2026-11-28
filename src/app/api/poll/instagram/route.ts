import { after } from "next/server";
import { db } from "@/lib/db";
import { igPollConversations, isRateLimit } from "@/lib/channels/instagram";
import { takeUsagePeak } from "@/lib/channels/meta";
import { handleInbound, handleOwnerEcho } from "@/lib/bot/pipeline";
import { cronAuthorized } from "@/lib/webhook";

export const maxDuration = 120;

// Meta counts requests over a rolling hour, so repeated blocks get longer pauses: 15 → 30 → 60 min.
const BACKOFF_STEPS_MIN = [15, 30, 60];

/**
 * Called every ~30 seconds by a Supabase cron job. Reads new Instagram DMs through the
 * conversations API (fallback for when Meta doesn't deliver DM webhooks) and feeds them to the bot.
 * Does nothing unless "ig_polling" is switched on in the CRM (Ещё → Подключение Instagram).
 * Uses as few Meta API calls as possible and pauses for 15 minutes if Meta reports a rate limit.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const { data } = await db().from("settings").select("key,value")
    .in("key", ["ig_polling", "ig_poll_since", "ig_poll_seen", "ig_poll_backoff_until", "ig_poll_backoff_level", "ig_last_poll", "ig_api_usage", "ig_last_dm_webhook"]);
  const map = new Map((data ?? []).map((r) => [r.key as string, r.value]));
  if (map.get("ig_polling") !== true) return Response.json({ skipped: "polling off" });
  const backoff = map.get("ig_poll_backoff_until") as string | undefined;
  if (backoff && Date.parse(backoff) > Date.now()) return Response.json({ skipped: "rate limit backoff", until: backoff });

  // Adaptive pace: fast while someone is chatting, slower when quiet or when Meta's usage meter is high.
  const lastDmWebhook = map.get("ig_last_dm_webhook") as string | undefined;
  const webhooksAlive = Boolean(lastDmWebhook && Date.now() - Date.parse(lastDmWebhook) < 6 * 3600_000);
  // Webhooks deliver DMs instantly → polling is only a safety net every 5 minutes.
  const gap = webhooksAlive ? 300 : await minGapSeconds(
    map.get("ig_api_usage") as { pct: number; at: string } | undefined,
  );
  const lastPoll = map.get("ig_last_poll") as { at: string } | undefined;
  if (lastPoll && Date.now() - Date.parse(lastPoll.at) < gap * 1000 - 3000) {
    return Response.json({ skipped: "throttled", gap });
  }

  // First run: start from "now" so old conversations are never answered.
  const since = (map.get("ig_poll_since") as string | undefined) ?? new Date().toISOString();
  if (!map.has("ig_poll_since")) await save("ig_poll_since", since);
  const seen = (map.get("ig_poll_seen") as Record<string, string> | undefined) ?? {};

  after(async () => {
    try {
      const { messages, seen: nextSeen } = await igPollConversations(since, seen);
      await save("ig_poll_seen", nextSeen);
      const jobs: Promise<unknown>[] = [];
      for (const m of messages) {
        if (m.kind === "echo") {
          await handleOwnerEcho("instagram", m.customerId, m.mid, m.text);
        } else {
          // Conversations run in parallel; each waits a few seconds for more messages before replying.
          jobs.push(handleInbound({
            channel: "instagram", externalId: m.customerId, messageId: m.mid, text: m.text, username: m.username,
            media: m.images.map((url) => ({ type: "image" as const, url })),
          }).catch((e) => console.error("[ig poll] handle failed", e)));
        }
      }
      await Promise.allSettled(jobs);
      await save("ig_last_poll", { at: new Date().toISOString(), found: messages.length, ok: true });
      await save("ig_poll_backoff_level", -1); // healthy again → next block starts at 15 min
      const pct = takeUsagePeak();
      if (pct != null) await save("ig_api_usage", { pct, at: new Date().toISOString() });
    } catch (e) {
      console.error("[ig poll]", e);
      const limited = isRateLimit(e);
      let minutes = 0;
      if (limited) {
        // Blocked again within an hour of the last pause → next, longer step.
        const prevUntil = backoff ? Date.parse(backoff) : 0;
        const prevLevel = Number(map.get("ig_poll_backoff_level") ?? -1);
        const level = Date.now() - prevUntil < 60 * 60_000 ? Math.min(prevLevel + 1, BACKOFF_STEPS_MIN.length - 1) : 0;
        minutes = BACKOFF_STEPS_MIN[level];
        await save("ig_poll_backoff_until", new Date(Date.now() + minutes * 60_000).toISOString());
        await save("ig_poll_backoff_level", level);
      }
      await save("ig_last_poll", {
        at: new Date().toISOString(), ok: false,
        error: limited ? `Meta: лимит запросов, пауза ${minutes} минут` : (e as Error).message,
      });
    }
  });
  return Response.json({ ok: true });
}

/**
 * Seconds to wait between inbox checks:
 *  Meta usage > 85% → 300 s, > 60% → 120 s; otherwise 30 s if a customer wrote in the
 *  last 10 minutes (the cron runs every 30 s), else 90 s.
 */
async function minGapSeconds(usage: { pct: number; at: string } | undefined): Promise<number> {
  const fresh = usage && Date.now() - Date.parse(usage.at) < 15 * 60_000;
  const pct = fresh ? usage.pct : 0;
  if (pct > 85) return 300;
  if (pct > 70) return 120;
  if (pct > 50) return 60;
  const { data } = await db().from("conversations").select("last_customer_message_at")
    .eq("channel", "instagram").order("last_customer_message_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  const last = data?.last_customer_message_at ? Date.parse(data.last_customer_message_at) : 0;
  return Date.now() - last < 10 * 60_000 ? 0 : 90;
}

async function save(key: string, value: unknown) {
  await db().from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
}
