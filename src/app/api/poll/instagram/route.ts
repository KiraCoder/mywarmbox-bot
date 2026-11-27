import { after } from "next/server";
import { db } from "@/lib/db";
import { igPollConversations, isRateLimit } from "@/lib/channels/instagram";
import { handleInbound, handleOwnerEcho } from "@/lib/bot/pipeline";
import { cronAuthorized } from "@/lib/webhook";

export const maxDuration = 120;

const BACKOFF_MS = 15 * 60_000;

/**
 * Called every ~30 seconds by a Supabase cron job. Reads new Instagram DMs through the
 * conversations API (fallback for when Meta doesn't deliver DM webhooks) and feeds them to the bot.
 * Does nothing unless "ig_polling" is switched on in the CRM (Ещё → Подключение Instagram).
 * Uses as few Meta API calls as possible and pauses for 15 minutes if Meta reports a rate limit.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const { data } = await db().from("settings").select("key,value")
    .in("key", ["ig_polling", "ig_poll_since", "ig_poll_seen", "ig_poll_backoff_until"]);
  const map = new Map((data ?? []).map((r) => [r.key as string, r.value]));
  if (map.get("ig_polling") !== true) return Response.json({ skipped: "polling off" });
  const backoff = map.get("ig_poll_backoff_until") as string | undefined;
  if (backoff && Date.parse(backoff) > Date.now()) return Response.json({ skipped: "rate limit backoff", until: backoff });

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
    } catch (e) {
      console.error("[ig poll]", e);
      const limited = isRateLimit(e);
      if (limited) await save("ig_poll_backoff_until", new Date(Date.now() + BACKOFF_MS).toISOString());
      await save("ig_last_poll", {
        at: new Date().toISOString(), ok: false,
        error: limited ? "Meta: лимит запросов, пауза 15 минут" : (e as Error).message,
      });
    }
  });
  return Response.json({ ok: true });
}

async function save(key: string, value: unknown) {
  await db().from("settings").upsert({ key, value, updated_at: new Date().toISOString() });
}
