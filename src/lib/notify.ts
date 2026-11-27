import "server-only";
import { getSettings } from "./settings";
import { env } from "./env";
import { sendPush } from "./push";
import { isOutsideWindow, waSendTemplate, waSendText } from "./channels/whatsapp";

/**
 * Tell the owner about something (new order, handoff, low stock, reports).
 * Always sent as a push notification to the CRM app on her phone; tapping it opens `url`.
 * Also sent to WhatsApp if WhatsApp is ever connected (WA_* variables + owner number).
 */
export async function notifyOwner(text: string, opts: { url?: string; title?: string; tag?: string } = {}): Promise<boolean> {
  const lines = text.trim().split("\n").filter((l) => l.trim() !== "");
  const title = opts.title ?? lines[0] ?? "MyWarmBox";
  const body = (opts.title ? lines : lines.slice(1)).join("\n").slice(0, 400);
  const pushed = await sendPush({ title, body, url: opts.url ?? "/", tag: opts.tag });

  const whatsapp = await sendWhatsApp(text);
  return pushed > 0 || whatsapp;
}

async function sendWhatsApp(text: string): Promise<boolean> {
  if (!env.waToken || !env.waPhoneNumberId) return false;
  const s = await getSettings();
  if (!s.owner_whatsapp) return false;
  try {
    await waSendText(s.owner_whatsapp, text);
    return true;
  } catch (e) {
    if (isOutsideWindow(e) && s.wa_template_alert) {
      try {
        await waSendTemplate(s.owner_whatsapp, s.wa_template_alert, s.wa_template_lang || "ru", text);
        return true;
      } catch (e2) {
        console.error("[notify] WhatsApp template failed", e2);
        return false;
      }
    }
    console.error("[notify] WhatsApp failed", e);
    return false;
  }
}
