import "server-only";
import { db } from "../db";
import { env } from "../env";
import { metaFetch, splitMessage } from "./meta";

// Instagram API with Instagram Login (no Facebook Page needed).
const base = () => `https://graph.instagram.com/${env.graphVersion}`;

let cached: { value: string; at: number } | null = null;

/** The refreshed token lives in the settings table; IG_ACCESS_TOKEN is the first one. */
async function token(): Promise<string> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
  const { data } = await db().from("settings").select("value").eq("key", "ig_access_token").maybeSingle();
  const t = (data?.value as string | undefined) || env.igAccessToken;
  if (!t) throw new Error("IG_ACCESS_TOKEN is not set");
  cached = { value: t, at: Date.now() };
  return t;
}

/** Send a text DM. Returns the platform message ids. Instagram allows 1000 chars per message. */
export async function igSendText(recipientId: string, text: string): Promise<string[]> {
  const ids: string[] = [];
  for (const part of splitMessage(text, 950)) {
    const r = await metaFetch(`${base()}/me/messages`, await token(), { recipient: { id: recipientId }, message: { text: part } });
    if (r.message_id) ids.push(r.message_id);
  }
  return ids;
}

export async function igSendImage(recipientId: string, url: string): Promise<string[]> {
  const r = await metaFetch(`${base()}/me/messages`, await token(), {
    recipient: { id: recipientId },
    message: { attachment: { type: "image", payload: { url } } },
  });
  return r.message_id ? [r.message_id] : [];
}

/** Look up a customer's @username and name (best effort). */
export async function igProfile(igsid: string): Promise<{ username?: string; name?: string }> {
  try {
    return await metaFetch(`${base()}/${igsid}?fields=username,name`, await token());
  } catch {
    return {};
  }
}

/** Long-lived Instagram tokens last 60 days; refreshing extends them. */
export async function igRefreshToken(): Promise<{ expires_in: number }> {
  const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(await token())}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(json?.error?.message ?? "refresh failed");
  await db().from("settings").upsert({ key: "ig_access_token", value: json.access_token, updated_at: new Date().toISOString() });
  cached = { value: json.access_token, at: Date.now() };
  return { expires_in: json.expires_in };
}

export interface IgInbound {
  kind: "message" | "echo";
  customerId: string;
  mid: string;
  text: string;
  images: string[];
  timestamp: number;
}

/** Parse an Instagram webhook body into simple events. */
export function parseInstagramWebhook(body: any): IgInbound[] {
  const out: IgInbound[] = [];
  for (const entry of body?.entry ?? []) {
    const ownId = String(entry.id ?? "");
    for (const ev of entry.messaging ?? []) {
      const msg = ev.message;
      if (!msg || msg.is_deleted || msg.is_unsupported) continue;
      const isEcho = Boolean(msg.is_echo) || String(ev.sender?.id) === ownId;
      const images = (msg.attachments ?? [])
        .filter((a: any) => a.type === "image" && a.payload?.url)
        .map((a: any) => a.payload.url as string);
      const other = (msg.attachments ?? []).filter((a: any) => a.type !== "image").map((a: any) => `[${a.type}]`);
      const text = [msg.text ?? "", ...other].join(" ").trim();
      out.push({
        kind: isEcho ? "echo" : "message",
        customerId: String(isEcho ? ev.recipient?.id : ev.sender?.id),
        mid: String(msg.mid),
        text,
        images,
        timestamp: Number(ev.timestamp ?? Date.now()),
      });
    }
  }
  return out;
}
