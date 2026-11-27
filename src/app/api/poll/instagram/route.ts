import { after } from "next/server";
import { db } from "@/lib/db";
import { igPollConversations } from "@/lib/channels/instagram";
import { handleInbound, handleOwnerEcho } from "@/lib/bot/pipeline";
import { cronAuthorized } from "@/lib/webhook";

export const maxDuration = 120;

/**
 * Called every ~20 seconds by a Supabase cron job. Reads new Instagram DMs through the
 * conversations API (fallback for when Meta doesn't deliver DM webhooks) and feeds them to the bot.
 * Does nothing unless "ig_polling" is switched on in the CRM (Ещё → Подключение Instagram).
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401 });
  const { data } = await db().from("settings").select("key,value").in("key", ["ig_polling", "ig_poll_since"]);
  const map = new Map((data ?? []).map((r) => [r.key as string, r.value]));
  if (map.get("ig_polling") !== true) return Response.json({ skipped: "polling off" });

  // First run: start from "now" so old conversations are never answered.
  const since = (map.get("ig_poll_since") as string | undefined) ?? new Date().toISOString();
  if (!map.has("ig_poll_since")) await saveSince(since);

  after(async () => {
    try {
      // Small overlap so a message created at the cursor second isn't skipped; dedupe prevents double replies.
      const { messages, newestIso } = await igPollConversations(new Date(Date.parse(since) - 60_000).toISOString());
      if (newestIso && newestIso > since) await saveSince(newestIso);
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
      await db().from("settings").upsert({ key: "ig_last_poll", value: { at: new Date().toISOString(), found: messages.length, ok: true }, updated_at: new Date().toISOString() });
    } catch (e) {
      console.error("[ig poll]", e);
      await db().from("settings").upsert({ key: "ig_last_poll", value: { at: new Date().toISOString(), ok: false, error: (e as Error).message }, updated_at: new Date().toISOString() });
    }
  });
  return Response.json({ ok: true });
}

async function saveSince(iso: string) {
  await db().from("settings").upsert({ key: "ig_poll_since", value: iso, updated_at: new Date().toISOString() });
}
