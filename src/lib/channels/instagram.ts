import "server-only";
import { db } from "../db";
import { env } from "../env";
import { MetaApiError, metaFetch, splitMessage } from "./meta";

/**
 * Two ways Meta connects Instagram DMs, picked automatically from the token:
 *
 *  - "instagram_login": older apps. Token starts with "IG…", host graph.instagram.com,
 *    send with POST /me/messages. Token expires after 60 days and is refreshed by cron.
 *  - "unified": apps created since late 2026 ("API setup with Unified login" /
 *    Facebook Login for Business). Token is a never-expiring business system-user token
 *    ("EAA…"), host graph.facebook.com, messages go through the Facebook Page linked to
 *    the Instagram account (POST /{page-id}/messages with the Page token).
 *
 * Incoming webhooks have the same shape in both modes.
 */
export type IgMode = "instagram_login" | "unified";

let cached: { value: string; at: number } | null = null;

/** The refreshed token (instagram_login) lives in the settings table; IG_ACCESS_TOKEN is the first one. */
async function token(): Promise<string> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
  const { data } = await db().from("settings").select("value").eq("key", "ig_access_token").maybeSingle();
  const t = (data?.value as string | undefined) || env.igAccessToken;
  if (!t) throw new Error("IG_ACCESS_TOKEN is not set");
  cached = { value: t, at: Date.now() };
  return t;
}

export function modeOf(t: string): IgMode {
  return t.startsWith("IG") ? "instagram_login" : "unified";
}

const igBase = () => `https://graph.instagram.com/${env.graphVersion}`;
const fbBase = () => `https://graph.facebook.com/${env.graphVersion}`;

// ── Unified login: find the Page linked to the shop's Instagram and its Page token ──
export interface UnifiedContext {
  pageId: string | null;
  pageToken: string | null;
  igId: string | null;
  igUsername: string | null;
}

let ctxCache: { value: UnifiedContext; at: number } | null = null;

/**
 * Resolve the Page and Instagram account the system-user token can act for.
 * IDs saved from the CRM diagnostics screen (settings ig_page_id / ig_account_id) win.
 */
export async function unifiedContext(force = false): Promise<UnifiedContext> {
  if (!force && ctxCache && Date.now() - ctxCache.at < 30 * 60_000) return ctxCache.value;
  const t = await token();
  const saved = await db().from("settings").select("key,value").in("key", ["ig_page_id", "ig_account_id"]);
  const savedMap = new Map((saved.data ?? []).map((r) => [r.key as string, String(r.value)]));
  const ctx: UnifiedContext = { pageId: savedMap.get("ig_page_id") ?? null, pageToken: null, igId: savedMap.get("ig_account_id") ?? null, igUsername: null };
  // Save API calls (Meta rate limits): with a known Instagram ID and no Page configured,
  // only look for Pages when explicitly asked (diagnostics screen).

  try {
    const r = await metaFetch(`${fbBase()}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50`, t);
    const pages: any[] = r.data ?? [];
    const page = pages.find((p) => ctx.pageId ? p.id === ctx.pageId : ctx.igId ? p.instagram_business_account?.id === ctx.igId : p.instagram_business_account)
      ?? pages[0];
    if (page) {
      ctx.pageId ??= page.id;
      ctx.pageToken = page.access_token ?? null;
      ctx.igId ??= page.instagram_business_account?.id ?? null;
      ctx.igUsername = page.instagram_business_account?.username ?? null;
    }
  } catch (e) {
    console.warn("[instagram] /me/accounts failed:", (e as Error).message);
  }
  if (ctx.pageId && !ctx.pageToken) {
    try {
      const r = await metaFetch(`${fbBase()}/${ctx.pageId}?fields=access_token,instagram_business_account{id,username}`, t);
      ctx.pageToken = r.access_token ?? null;
      ctx.igId ??= r.instagram_business_account?.id ?? null;
      ctx.igUsername ??= r.instagram_business_account?.username ?? null;
    } catch (e) {
      console.warn("[instagram] page token lookup failed:", (e as Error).message);
    }
  }
  if (ctx.pageId && !savedMap.get("ig_page_id")) {
    await db().from("settings").upsert({ key: "ig_page_id", value: ctx.pageId, updated_at: new Date().toISOString() });
  }
  ctxCache = { value: ctx, at: Date.now() };
  return ctx;
}

/** Ordered list of (url, token) pairs to try when sending, for the current mode. */
async function sendTargets(): Promise<{ url: string; token: string; label: string }[]> {
  const t = await token();
  if (modeOf(t) === "instagram_login") return [{ url: `${igBase()}/me/messages`, token: t, label: "ig/me" }];
  const c = await unifiedContext();
  const out: { url: string; token: string; label: string }[] = [];
  if (c.pageId && c.pageToken) out.push({ url: `${fbBase()}/${c.pageId}/messages`, token: c.pageToken, label: "page token" });
  if (c.pageId) out.push({ url: `${fbBase()}/${c.pageId}/messages`, token: t, label: "page id + system token" });
  if (c.igId) out.push({ url: `${fbBase()}/${c.igId}/messages`, token: t, label: "ig id + system token" });
  out.push({ url: `${fbBase()}/me/messages`, token: c.pageToken ?? t, label: "me" });
  return out;
}

let workingTarget: string | null = null;

async function sendPayload(payload: unknown): Promise<string[]> {
  const targets = await sendTargets();
  // Try the target that worked last time first.
  targets.sort((a, b) => Number(b.label === workingTarget) - Number(a.label === workingTarget));
  let lastErr: unknown;
  for (const tg of targets) {
    try {
      const r = await metaFetch(tg.url, tg.token, payload);
      workingTarget = tg.label;
      return r.message_id ? [r.message_id] : [];
    } catch (e) {
      lastErr = e;
      // A policy refusal (e.g. outside the 24h window) is the same for every target.
      if (e instanceof MetaApiError && (e.code === 10 || e.code === 551 || e.code === 2018278)) throw e;
    }
  }
  throw lastErr ?? new Error("No Instagram send target available");
}

/** Send a text DM. Returns the platform message ids. Instagram allows 1000 chars per message. */
export async function igSendText(recipientId: string, text: string): Promise<string[]> {
  const ids: string[] = [];
  for (const part of splitMessage(text, 950)) {
    ids.push(...(await sendPayload({ recipient: { id: recipientId }, message: { text: part } })));
  }
  return ids;
}

export async function igSendImage(recipientId: string, url: string): Promise<string[]> {
  return sendPayload({ recipient: { id: recipientId }, message: { attachment: { type: "image", payload: { url } } } });
}

/** Look up a customer's @username and name (best effort). */
export async function igProfile(igsid: string): Promise<{ username?: string; name?: string }> {
  try {
    const t = await token();
    if (modeOf(t) === "instagram_login") return await metaFetch(`${igBase()}/${igsid}?fields=username,name`, t);
    const c = await unifiedContext();
    return await metaFetch(`${fbBase()}/${igsid}?fields=username,name`, c.pageToken ?? t);
  } catch {
    return {};
  }
}

/** Instagram-login tokens last 60 days; refreshing extends them. System-user tokens never expire. */
export async function igRefreshToken(): Promise<{ expires_in: number | null; skipped?: string }> {
  const t = await token();
  if (modeOf(t) === "unified") return { expires_in: null, skipped: "system user token does not expire" };
  const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(t)}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(json?.error?.message ?? "refresh failed");
  await db().from("settings").upsert({ key: "ig_access_token", value: json.access_token, updated_at: new Date().toISOString() });
  cached = { value: json.access_token, at: Date.now() };
  return { expires_in: json.expires_in };
}

// ── Diagnostics for the CRM "Instagram connection" screen ──────────────────────
export interface DiagStep { name: string; ok: boolean; detail: string }

/** Run read-only checks against Meta and report what works. Never returns tokens. */
export async function igDiagnose(): Promise<{ mode: IgMode | null; steps: DiagStep[]; ctx: UnifiedContext | null }> {
  const steps: DiagStep[] = [];
  let t: string;
  try { t = await token(); } catch (e) {
    return { mode: null, steps: [{ name: "Токен IG_ACCESS_TOKEN", ok: false, detail: (e as Error).message }], ctx: null };
  }
  const mode = modeOf(t);
  steps.push({ name: "Тип подключения", ok: true, detail: mode === "unified" ? "Unified login (graph.facebook.com, бессрочный токен)" : "Instagram login (graph.instagram.com)" });
  const run = async (name: string, fn: () => Promise<string>) => {
    try { steps.push({ name, ok: true, detail: await fn() }); } catch (e) { steps.push({ name, ok: false, detail: (e as Error).message }); }
  };

  if (mode === "instagram_login") {
    await run("Аккаунт Instagram", async () => {
      const r = await metaFetch(`${igBase()}/me?fields=user_id,username`, t);
      return `@${r.username} (id ${r.user_id})`;
    });
    return { mode, steps, ctx: null };
  }

  await run("Токен (кто это)", async () => { const r = await metaFetch(`${fbBase()}/me?fields=id,name`, t); return `${r.name} (id ${r.id})`; });
  await run("Разрешения токена", async () => {
    const r = await metaFetch(`${fbBase()}/me/permissions`, t);
    const granted = (r.data ?? []).filter((p: any) => p.status === "granted").map((p: any) => p.permission);
    return granted.length ? granted.join(", ") : "список пуст";
  });
  await run("Страницы Facebook (me/accounts)", async () => {
    const r = await metaFetch(`${fbBase()}/me/accounts?fields=id,name,instagram_business_account{id,username}`, t);
    const list = (r.data ?? []).map((p: any) => `${p.name} (page ${p.id}${p.instagram_business_account ? `, IG @${p.instagram_business_account.username} ${p.instagram_business_account.id}` : ", без IG"})`);
    if (!list.length) throw new Error("Токен не видит ни одной страницы");
    return list.join("; ");
  });
  await run("Instagram-аккаунты (me/assigned_instagram_accounts)", async () => {
    const r = await metaFetch(`${fbBase()}/me/assigned_instagram_accounts`, t);
    const list = (r.data ?? []).map((a: any) => a.username ? `@${a.username} (${a.id})` : a.id);
    return list.length ? list.join(", ") : "пусто";
  });
  const ctx = await unifiedContext(true);
  if (ctx.igId) {
    await run("Чтение переписок (conversations)", async () => {
      const r = await metaFetch(`${fbBase()}/${ctx.igId}/conversations?platform=instagram&fields=id,updated_time&limit=5`, t);
      const list = r.data ?? [];
      return list.length ? `видно ${list.length} посл. переписок, последняя: ${list[0].updated_time}` : "переписок не видно";
    });
  }
  steps.push({ name: "Найдено", ok: Boolean(ctx.pageId && ctx.igId), detail: `page: ${ctx.pageId ?? "—"} · IG: ${ctx.igId ?? "—"}${ctx.igUsername ? ` (@${ctx.igUsername})` : ""} · page token: ${ctx.pageToken ? "есть" : "нет"}` });
  if (ctx.pageId) {
    await run("Подписка страницы на вебхуки", async () => {
      const r = await metaFetch(`${fbBase()}/${ctx.pageId}/subscribed_apps`, ctx.pageToken ?? t);
      const apps = (r.data ?? []).map((a: any) => `${a.name ?? a.id}: ${(a.subscribed_fields ?? []).join(", ") || "—"}`);
      return apps.length ? apps.join("; ") : "не подписана";
    });
  }
  return { mode, steps, ctx };
}

/** Subscribe the Page (and the Instagram account) to message webhooks for this app. */
export async function igSubscribeWebhooks(): Promise<DiagStep[]> {
  const t = await token();
  const steps: DiagStep[] = [];
  if (modeOf(t) === "instagram_login") {
    try {
      await metaFetch(`${igBase()}/me/subscribed_apps?subscribed_fields=messages`, t, {});
      steps.push({ name: "Instagram: подписка на messages", ok: true, detail: "готово" });
    } catch (e) { steps.push({ name: "Instagram: подписка на messages", ok: false, detail: (e as Error).message }); }
    return steps;
  }
  const c = await unifiedContext(true);
  if (c.pageId) {
    try {
      await metaFetch(`${fbBase()}/${c.pageId}/subscribed_apps?subscribed_fields=messages,messaging_postbacks`, c.pageToken ?? t, {});
      steps.push({ name: "Страница: подписка на messages", ok: true, detail: "готово" });
    } catch (e) { steps.push({ name: "Страница: подписка на messages", ok: false, detail: (e as Error).message }); }
  }
  if (c.igId) {
    try {
      await metaFetch(`${fbBase()}/${c.igId}/subscribed_apps?subscribed_fields=messages,messaging_postbacks,message_reactions`, t, {});
      steps.push({ name: "Instagram: подписка на messages", ok: true, detail: "готово" });
    } catch (e) { steps.push({ name: "Instagram: подписка на messages", ok: false, detail: (e as Error).message }); }
  }
  if (!c.pageId && !c.igId) steps.push({ name: "Подписка", ok: false, detail: "Не найдены страница и Instagram-аккаунт. Укажите их ID ниже." });
  return steps;
}

/** Webhook attachments → images for the AI + short notes ("клиент переслал публикацию …"). */
export function webhookAttachments(list: any[]): { images: string[]; notes: string[] } {
  const images: string[] = [];
  const notes: string[] = [];
  for (const a of list) {
    const url = a?.payload?.url as string | undefined;
    const title = a?.payload?.title as string | undefined;
    switch (a?.type) {
      case "image":
        if (url) images.push(url);
        break;
      case "ig_post": case "share": case "ig_reel": case "reel": case "template":
        if (url) images.push(url);
        notes.push(`[клиент переслал публикацию${title ? `: «${title.slice(0, 200)}»` : ""}]`);
        break;
      case "story_mention":
        notes.push("[клиент отметил вас в истории]");
        break;
      case "audio":
        notes.push("[голосовое сообщение]");
        break;
      case "video":
        notes.push("[видео]");
        break;
      default:
        notes.push("[вложение]");
    }
  }
  return { images: images.slice(0, 3), notes: [...new Set(notes)] };
}

export interface IgInbound {
  kind: "message" | "echo";
  customerId: string;
  mid: string;
  text: string;
  images: string[];
  timestamp: number;
}

/** Parse an Instagram webhook body into simple events (same shape in both modes). */
export function parseInstagramWebhook(body: any): IgInbound[] {
  const out: IgInbound[] = [];
  for (const entry of body?.entry ?? []) {
    const ownId = String(entry.id ?? "");
    // Real DMs arrive in entry.messaging[]; some newer deliveries (and the dashboard "Test" button)
    // use entry.changes[] with field "messages". Accept both.
    const events = [
      ...(entry.messaging ?? []),
      // When another app is the "primary receiver" of the inbox, Meta sends DMs to us as standby.
      ...(entry.standby ?? []),
      ...(entry.changes ?? []).filter((c: any) => c?.field === "messages" && c.value).map((c: any) => c.value),
    ];
    for (const ev of events) {
      // Meta's dashboard sample payload: ignore so it never creates a fake chat.
      if (ev?.message?.text === "random_text" && String(ev?.sender?.id) === "12334") continue;
      const msg = ev.message;
      if (!msg || msg.is_deleted || msg.is_unsupported) continue;
      const isEcho = Boolean(msg.is_echo) || String(ev.sender?.id) === ownId;
      const { images, notes } = webhookAttachments(msg.attachments ?? []);
      if (msg.reply_to?.story) notes.push("[ответ на вашу историю]");
      const text = [msg.text ?? "", ...notes].join(" ").trim();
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

// ── Polling fallback ───────────────────────────────────────────────────────────
// Under Meta's "Unified login" (new apps, late 2026) DM webhooks may never arrive, while the
// conversations API shows new DMs within seconds. The poller reads recent conversations and
// turns new messages into the same events the webhook would have produced.

export interface PolledMessage {
  kind: "message" | "echo";
  customerId: string;      // IG-scoped ID of the customer (same ID webhooks use)
  username?: string;
  mid: string;
  text: string;
  images: string[];
  createdAt: string;
}

// Message fields for polling. The extended set also asks for shared posts/stories (customers often
// forward a post or tap an ad: "[post] + Сколько стоит?"). If Meta rejects it, fall back to basic.
const MSG_FIELDS_FULL = "id,created_time,from,to,message,attachments,shares{link,name,description},story";
const MSG_FIELDS_BASIC = "id,created_time,from,to,message,attachments";
let msgFields = MSG_FIELDS_FULL;

/**
 * ONE Meta call per poll: the 10 latest conversations together with their newest messages
 * (nested field expansion), instead of one call per conversation. Meta's app limit counts requests,
 * so this keeps busy periods cheap.
 */
export async function igPollConversations(
  sinceIso: string,
  seen: Record<string, string>,
): Promise<{ messages: PolledMessage[]; seen: Record<string, string> }> {
  const t = await token();
  const isIgLogin = modeOf(t) === "instagram_login";
  const base = isIgLogin ? igBase() : fbBase();
  const ctx = isIgLogin ? null : await unifiedContext();
  const igId = isIgLogin ? "me" : ctx?.igId;
  if (!igId) throw new Error("Instagram account ID is unknown (save it on the diagnostics screen)");

  const url = (fields: string) =>
    `${base}/${igId}/conversations?platform=instagram&limit=10&fields=id,updated_time,messages.limit(6){${fields}}`;
  let list: any;
  try {
    list = await metaFetch(url(msgFields), t);
  } catch (e) {
    if (msgFields !== MSG_FIELDS_BASIC && e instanceof MetaApiError && e.code === 100) {
      msgFields = MSG_FIELDS_BASIC; // this API version doesn't know shares/story
      list = await metaFetch(url(msgFields), t);
    } else throw e;
  }

  const since = Date.parse(sinceIso);
  const out: PolledMessage[] = [];
  const nextSeen: Record<string, string> = { ...seen };

  for (const conv of list.data ?? []) {
    const updatedIso = String(conv.updated_time ?? "");
    const lastSeen = seen[conv.id] ? Date.parse(seen[conv.id]) : since;
    if (!(Date.parse(updatedIso) > lastSeen)) continue;
    nextSeen[conv.id] = updatedIso;
    for (const m of conv.messages?.data ?? []) {
      const created = Date.parse(m.created_time ?? "");
      if (!(created > lastSeen)) continue;
      const fromId = String(m.from?.id ?? "");
      const fromShop = fromId === String(igId) || Boolean(ctx?.igUsername && m.from?.username === ctx.igUsername);
      const other = fromShop ? m.to?.data?.[0] : m.from;
      const { images, note } = describeAttachments(m);
      const text = [String(m.message ?? "").trim(), note].filter(Boolean).join(" ");
      out.push({
        kind: fromShop ? "echo" : "message",
        customerId: String(other?.id ?? ""),
        username: other?.username,
        mid: String(m.id),
        text: text || (images.length ? "" : "[вложение]"),
        images,
        createdAt: m.created_time,
      });
    }
  }
  const keep = new Set((list.data ?? []).map((c: any) => c.id));
  for (const k of Object.keys(nextSeen)) if (!keep.has(k)) delete nextSeen[k];

  out.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return { messages: out.filter((m) => m.customerId), seen: nextSeen };
}

/** Turn attachments / shared posts / story replies into images for the AI and a short text note. */
export function describeAttachments(m: any): { images: string[]; note: string } {
  const images: string[] = [];
  const notes: string[] = [];
  for (const a of m.attachments?.data ?? []) {
    const img = a.image_data?.url ?? a.image_data?.preview_url ?? a.video_data?.preview_url;
    if (img) images.push(img);
    const title = a.generic_template?.title ?? a.name;
    if (a.generic_template || a.share || (!img && title)) notes.push(`[клиент переслал публикацию${title ? `: «${String(title).slice(0, 200)}»` : ""}]`);
    else if (!img) notes.push("[вложение]");
  }
  for (const sh of m.shares?.data ?? []) {
    const label = sh.name || sh.description;
    notes.push(`[клиент переслал публикацию${label ? `: «${String(label).slice(0, 200)}»` : ""}]`);
  }
  if (m.story) notes.push("[ответ на вашу историю]");
  return { images: images.slice(0, 3), note: [...new Set(notes)].join(" ") };
}

/** Meta rate-limit errors: (#4) app limit, (#17) user limit, (#32) page limit, (#613) calls limit, (#80002) IG limit. */
export function isRateLimit(e: unknown): boolean {
  return e instanceof MetaApiError && [4, 17, 32, 613, 80002].includes(e.code ?? -1);
}
