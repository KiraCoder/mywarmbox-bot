import { after } from "next/server";
import { env } from "@/lib/env";
import { verifyMetaSignature } from "@/lib/channels/meta";
import { parseInstagramWebhook } from "@/lib/channels/instagram";
import { handleInbound, handleOwnerEcho } from "@/lib/bot/pipeline";
import { verifyChallenge } from "@/lib/webhook";
import { db } from "@/lib/db";

async function rememberAccountId(id: string) {
  const { data } = await db().from("settings").select("value").eq("key", "ig_account_id").maybeSingle();
  if (data?.value) return;
  await db().from("settings").upsert({ key: "ig_account_id", value: id, updated_at: new Date().toISOString() });
}

async function recordWebhook(status: "ok" | "bad_signature") {
  await db().from("settings").upsert({ key: "ig_last_webhook", value: { at: new Date().toISOString(), status }, updated_at: new Date().toISOString() });
}

export const maxDuration = 120;

export const GET = (req: Request) => verifyChallenge(req);

export async function POST(req: Request) {
  const raw = await req.text();
  const signed = verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), env.igAppSecret);
  // Remember the last delivery for the CRM diagnostics screen (Ещё → Instagram).
  after(() => recordWebhook(signed ? "ok" : "bad_signature").catch(() => {}));
  if (!signed) return new Response("Bad signature", { status: 401 });
  const body = JSON.parse(raw);
  const events = parseInstagramWebhook(body);
  // entry.id is the shop's own Instagram account ID; remember it so replies can be sent through it.
  const ownId = String(body?.entry?.[0]?.id ?? "");
  if (/^\d{5,}$/.test(ownId)) after(() => rememberAccountId(ownId).catch(() => {}));
  // Real DMs via webhook → the inbox poller can switch to a slow safety-net pace.
  if (events.some((e) => e.kind === "message")) {
    after(async () => {
      await db().from("settings").upsert({ key: "ig_last_dm_webhook", value: new Date().toISOString(), updated_at: new Date().toISOString() });
    });
  }
  // Answer Meta immediately; do the work after the response is sent.
  after(async () => {
    await Promise.all(events.map(async (ev) => {
      try {
        if (ev.kind === "echo") await handleOwnerEcho("instagram", ev.customerId, ev.mid, ev.text);
        else await handleInbound({
          channel: "instagram", externalId: ev.customerId, messageId: ev.mid, text: ev.text,
          media: ev.images.map((url) => ({ type: "image" as const, url })),
        });
      } catch (e) {
        console.error("[instagram webhook]", e);
      }
    }));
  });
  return new Response("EVENT_RECEIVED", { status: 200 });
}
