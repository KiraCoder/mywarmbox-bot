import "server-only";
import { db, must } from "../db";
import { getSettings, type Settings } from "../settings";
import { notifyOwner } from "../notify";
import { igProfile, igSendImage, igSendText } from "../channels/instagram";
import { digits, waDownloadMedia, waSendImage, waSendText } from "../channels/whatsapp";
import type { Channel, Conversation } from "../types";
import { runAgent, type CustomerInput } from "./agent";
import { detectLanguage } from "./language";
import { handleOwnerCommand } from "./owner";

const DEBOUNCE_MS = 4000;  // wait for the customer to finish typing a burst of messages
const LOCK_SECONDS = 90;

export interface Inbound {
  channel: Channel;
  externalId: string;     // IG scoped id or WhatsApp phone digits
  messageId: string;
  text: string;
  media: { type: "image"; url?: string; wa_media_id?: string }[];
  displayName?: string;
  username?: string;      // Instagram @handle when already known (polling)
}

/** Fetch an image (customer photo / forwarded post) as base64; null if it can't be read. */
async function downloadImage(url: string): Promise<{ data: string; mime: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") ?? "").split(";")[0];
    if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(mime)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4_500_000) return null;
    return { data: buf.toString("base64"), mime };
  } catch {
    return null;
  }
}

/** Messengers show markdown literally: drop **bold**, __underline__ and # headings. */
export function cleanReply(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
}

/** Remember an event id; returns false if we've already seen it (Meta retries webhooks). */
async function firstTime(id: string): Promise<boolean> {
  const { error } = await db().from("processed_events").insert({ id });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(error.message);
}

async function upsertConversation(inb: Inbound): Promise<Conversation> {
  const existing = await db().from("conversations").select("*")
    .eq("channel", inb.channel).eq("external_id", inb.externalId).maybeSingle();
  if (existing.data) {
    const conv = existing.data as Conversation;
    if (inb.channel === "instagram" && !conv.username) {
      const username = inb.username ?? (await igProfile(inb.externalId)).username;
      if (username) {
        await db().from("conversations").update({ username }).eq("id", conv.id);
        conv.username = username;
      }
    }
    return conv;
  }

  let username: string | undefined = inb.username, name = inb.displayName;
  if (inb.channel === "instagram" && !username) {
    const p = await igProfile(inb.externalId);
    username = p.username; name = p.name ?? name;
  }
  const res = await db().from("conversations")
    .upsert({ channel: inb.channel, external_id: inb.externalId, username, display_name: name },
      { onConflict: "channel,external_id", ignoreDuplicates: false })
    .select("*").single();
  return must(res) as Conversation;
}

/** Entry point for every customer message from any channel. */
export async function handleInbound(inb: Inbound): Promise<void> {
  if (!(await firstTime(`${inb.channel}:${inb.messageId}`))) return;
  const settings = await getSettings();

  // The owner writing to the business WhatsApp = a command, not a customer.
  if (inb.channel === "whatsapp" && settings.owner_whatsapp && digits(settings.owner_whatsapp) === inb.externalId) {
    const answer = await handleOwnerCommand(inb.text);
    await waSendText(inb.externalId, answer);
    return;
  }

  const conv = await upsertConversation(inb);
  const inserted = must(await db().from("messages").insert({
    conversation_id: conv.id, role: "customer", text: inb.text, media: inb.media.length ? inb.media : null,
    external_id: inb.messageId,
  }).select("id").single()) as { id: number };

  const lang = detectLanguage(inb.text);
  await db().from("conversations").update({
    last_customer_message_at: new Date().toISOString(),
    last_message_preview: (inb.text || "📷 фото").slice(0, 140),
    customer_message_count: conv.customer_message_count + 1,
    // Switch to Russian only on a clearly Russian message (3+ words); short replies keep the chat's language.
    ...(lang === "ky" || (lang === "ru" && inb.text.trim().split(/\s+/).length >= 3) ? { language: lang } : {}),
  }).eq("id", conv.id);

  if (settings.bot_mode === "off") {
    await db().from("messages").update({ handled: true }).eq("id", inserted.id);
    const bucket = Math.floor(Date.now() / (6 * 3600_000));
    if (await firstTime(`offnotify:${conv.id}:${bucket}`)) {
      await notifyOwner(`💬 Новое сообщение (бот выключен)\n${label(conv)}\n«${inb.text.slice(0, 300)}»`, { url: `/chats/${conv.id}`, tag: `chat-${conv.id}` });
    }
    return;
  }

  if (conv.bot_paused_until && new Date(conv.bot_paused_until) > new Date()) return; // owner is handling it

  await new Promise((r) => setTimeout(r, DEBOUNCE_MS));
  const latest = await db().from("messages").select("id").eq("conversation_id", conv.id)
    .eq("role", "customer").order("id", { ascending: false }).limit(1).single();
  if (latest.data && latest.data.id !== inserted.id) return; // a newer message will trigger the reply

  await replyLoop(conv.id, settings, lang);
}

/** Take the lock, answer all unanswered customer messages, release, repeat if more arrived. */
async function replyLoop(convId: string, settings: Settings, langHint: string | null) {
  for (let round = 0; round < 3; round++) {
    const { data: got } = await db().rpc("acquire_conversation_lock", { p_id: convId, p_seconds: LOCK_SECONDS });
    if (!got) return; // another run holds it and will pick our message up after it finishes
    try {
      await replyOnce(convId, settings, langHint);
    } finally {
      await db().from("conversations").update({ processing_until: null }).eq("id", convId);
    }
    const pending = await db().from("messages").select("id", { count: "exact", head: true })
      .eq("conversation_id", convId).eq("role", "customer").eq("handled", false);
    if (!pending.count) return;
  }
}

async function replyOnce(convId: string, settings: Settings, langHint: string | null) {
  const conv = must(await db().from("conversations").select("*").eq("id", convId).single()) as Conversation;
  if (conv.bot_paused_until && new Date(conv.bot_paused_until) > new Date()) return;

  const pending = must(await db().from("messages").select("*").eq("conversation_id", convId)
    .eq("role", "customer").eq("handled", false).order("id")) as { id: number; text: string | null; media: Inbound["media"] | null }[];
  if (!pending.length) return;

  const input: CustomerInput = { texts: pending.map((m) => m.text ?? ""), images: [] };
  for (const m of pending) {
    for (const md of m.media ?? []) {
      if (md.url) {
        // Download ourselves: if Claude can't open an Instagram CDN link the whole reply would fail.
        const f = await downloadImage(md.url);
        if (f) input.images.push({ type: "base64", data: f.data, mime: f.mime });
      }
      else if (md.wa_media_id) {
        const f = await waDownloadMedia(md.wa_media_id);
        if (f) input.images.push({ type: "base64", data: f.data, mime: f.mime });
      }
    }
  }

  const send = sender(conv);
  const result = await runAgent({
    conversation: conv, settings, input, langHint,
    sendImage: async (url) => { await recordSent(conv.id, null, await send.image(url)); },
  });

  // Log what this reply cost (tokens × Claude price) for the analytics screen.
  await db().from("bot_runs").insert({
    conversation_id: conv.id, model: result.usage.model, api_calls: result.usage.calls,
    input_tokens: result.usage.input, cache_read_tokens: result.usage.cacheRead,
    cache_write_tokens: result.usage.cacheWrite, output_tokens: result.usage.output,
    cost_usd: Number(result.usage.costUsd.toFixed(5)),
  });

  // Mark handled before sending so a crash can't make the bot answer twice.
  await db().from("messages").update({ handled: true }).in("id", pending.map((m) => m.id));
  await db().from("conversations").update({ history: result.history }).eq("id", conv.id);

  const replyText = cleanReply(result.reply);
  const ids = await send.text(replyText);
  await recordSent(conv.id, replyText, ids);
}

async function recordSent(convId: string, text: string | null, ids: string[]) {
  await db().from("messages").insert({ conversation_id: convId, role: "bot", text: text ?? "📷 фото", external_id: ids[0] ?? null, handled: true });
  if (ids.length) await db().from("processed_events").upsert(ids.map((id) => ({ id: `sent:${id}` })));
}

function sender(c: Conversation) {
  if (c.channel === "instagram") return { text: (t: string) => igSendText(c.external_id, t), image: (u: string) => igSendImage(c.external_id, u) };
  if (c.channel === "whatsapp") return { text: (t: string) => waSendText(c.external_id, t), image: (u: string) => waSendImage(c.external_id, u) };
  throw new Error(`Cannot send on ${c.channel}`);
}

const label = (c: Conversation) =>
  c.channel === "instagram" ? `Instagram ${c.username ? "@" + c.username : c.display_name ?? ""}` : `WhatsApp +${c.external_id}`;

/**
 * A message that the business account sent but the bot didn't (owner replied by hand
 * in the Instagram app or the WhatsApp Business app). The bot steps back in that chat.
 */
export async function handleOwnerEcho(channel: Channel, customerId: string, messageId: string, text: string) {
  const seen = await db().from("processed_events").select("id").eq("id", `sent:${messageId}`).maybeSingle();
  if (seen.data) return; // our own bot message
  const { data: conv } = await db().from("conversations").select("id").eq("channel", channel).eq("external_id", customerId).maybeSingle();
  if (!conv) return;
  // The echo can arrive before we stored the id of a bot message: compare with recent bot texts.
  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const recent = await db().from("messages").select("text").eq("conversation_id", conv.id).eq("role", "bot").gte("created_at", since);
  if ((recent.data ?? []).some((m) => m.text && text && m.text.includes(text.slice(0, 200)))) return;
  if (!(await firstTime(`${channel}:echo:${messageId}`))) return;

  const settings = await getSettings();
  const until = new Date(Date.now() + settings.owner_takeover_hours * 3600_000).toISOString();
  await db().from("messages").insert({ conversation_id: conv.id, role: "owner", text, external_id: messageId, handled: true });
  await db().from("conversations").update({ bot_paused_until: until }).eq("id", conv.id);
}
