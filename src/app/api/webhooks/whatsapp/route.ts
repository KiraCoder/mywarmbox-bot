import { after } from "next/server";
import { env } from "@/lib/env";
import { verifyMetaSignature } from "@/lib/channels/meta";
import { parseWhatsAppWebhook } from "@/lib/channels/whatsapp";
import { handleInbound, handleOwnerEcho } from "@/lib/bot/pipeline";
import { verifyChallenge } from "@/lib/webhook";

export const maxDuration = 120;

export const GET = (req: Request) => verifyChallenge(req);

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), env.waAppSecret)) {
    return new Response("Bad signature", { status: 401 });
  }
  const events = parseWhatsAppWebhook(JSON.parse(raw));
  after(async () => {
    await Promise.all(events.map(async (ev) => {
      try {
        if (ev.kind === "echo") await handleOwnerEcho("whatsapp", ev.from, ev.id, ev.text);
        else await handleInbound({
          channel: "whatsapp", externalId: ev.from, messageId: ev.id, text: ev.text, displayName: ev.name,
          media: ev.imageIds.map((id) => ({ type: "image" as const, wa_media_id: id })),
        });
      } catch (e) {
        console.error("[whatsapp webhook]", e);
      }
    }));
  });
  return new Response("OK", { status: 200 });
}
