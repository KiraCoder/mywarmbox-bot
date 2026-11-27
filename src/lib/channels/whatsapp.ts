import "server-only";
import { env } from "../env";
import { MetaApiError, metaFetch, splitMessage } from "./meta";

const base = () => `https://graph.facebook.com/${env.graphVersion}`;

function creds() {
  const token = env.waToken, phoneId = env.waPhoneNumberId;
  if (!token || !phoneId) throw new Error("WA_ACCESS_TOKEN / WA_PHONE_NUMBER_ID are not set");
  return { token, phoneId };
}

export const digits = (s: string) => s.replace(/\D/g, "");

export async function waSendText(to: string, text: string): Promise<string[]> {
  const { token, phoneId } = creds();
  const ids: string[] = [];
  for (const part of splitMessage(text, 4000)) {
    const r = await metaFetch(`${base()}/${phoneId}/messages`, token, {
      messaging_product: "whatsapp", recipient_type: "individual", to: digits(to),
      type: "text", text: { body: part, preview_url: false },
    });
    ids.push(...(r.messages ?? []).map((m: any) => m.id));
  }
  return ids;
}

export async function waSendImage(to: string, link: string, caption?: string): Promise<string[]> {
  const { token, phoneId } = creds();
  const r = await metaFetch(`${base()}/${phoneId}/messages`, token, {
    messaging_product: "whatsapp", to: digits(to), type: "image", image: { link, caption },
  });
  return (r.messages ?? []).map((m: any) => m.id);
}

/**
 * Send an approved template with one body variable. Needed when the owner hasn't
 * written to the business number in the last 24 hours (WhatsApp's service window).
 * Template variables can't contain new lines, so the text is flattened.
 */
export async function waSendTemplate(to: string, name: string, lang: string, text: string): Promise<void> {
  const { token, phoneId } = creds();
  const flat = text.replace(/\s*\n+\s*/g, " · ").replace(/\s{4,}/g, "   ").slice(0, 1000);
  await metaFetch(`${base()}/${phoneId}/messages`, token, {
    messaging_product: "whatsapp", to: digits(to), type: "template",
    template: { name, language: { code: lang }, components: [{ type: "body", parameters: [{ type: "text", text: flat }] }] },
  });
}

/** True when WhatsApp refused a free-form message because the 24h window is closed. */
export function isOutsideWindow(e: unknown): boolean {
  return e instanceof MetaApiError && (e.code === 131047 || e.code === 470);
}

/** Download a customer's photo as base64 (WhatsApp media needs the access token). */
export async function waDownloadMedia(mediaId: string): Promise<{ data: string; mime: string } | null> {
  try {
    const { token } = creds();
    const meta = await metaFetch(`${base()}/${mediaId}`, token);
    const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4_500_000) return null;
    return { data: buf.toString("base64"), mime: meta.mime_type ?? "image/jpeg" };
  } catch {
    return null;
  }
}

export interface WaInbound {
  kind: "message" | "echo";
  from: string;        // customer phone (digits)
  name?: string;
  id: string;
  text: string;
  imageIds: string[];
}

/** Parse a WhatsApp Cloud API webhook body. Echoes = messages sent from the WhatsApp Business app (coexistence). */
export function parseWhatsAppWebhook(body: any): WaInbound[] {
  const out: WaInbound[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      const names = new Map<string, string>((v.contacts ?? []).map((c: any) => [String(c.wa_id), c.profile?.name]));
      for (const m of v.messages ?? []) {
        out.push({ kind: "message", from: String(m.from), name: names.get(String(m.from)), id: String(m.id), ...content(m) });
      }
      for (const m of v.message_echoes ?? []) {
        out.push({ kind: "echo", from: String(m.to), id: String(m.id), ...content(m) });
      }
    }
  }
  return out;
}

function content(m: any): { text: string; imageIds: string[] } {
  switch (m.type) {
    case "text": return { text: m.text?.body ?? "", imageIds: [] };
    case "image": return { text: m.image?.caption ?? "", imageIds: m.image?.id ? [m.image.id] : [] };
    case "button": return { text: m.button?.text ?? "", imageIds: [] };
    case "interactive": return { text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "", imageIds: [] };
    case "location": return { text: `[локация: ${m.location?.latitude},${m.location?.longitude} ${m.location?.address ?? ""}]`, imageIds: [] };
    case "audio": return { text: "[голосовое сообщение]", imageIds: [] };
    default: return { text: `[${m.type}]`, imageIds: [] };
  }
}
