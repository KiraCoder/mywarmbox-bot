"use server";

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { saveSettings, DEFAULT_SETTINGS, type Settings } from "@/lib/settings";
import type { OrderStatus } from "@/lib/types";
import { classifyCity, deliveryQuote } from "@/lib/bot/tools";
import { getSettings } from "@/lib/settings";
import { SESSION_COOKIE } from "@/lib/auth";

const str = (f: FormData, k: string) => (f.get(k) as string | null)?.trim() || null;
const numf = (f: FormData, k: string) => Number(String(f.get(k) ?? "").replace(",", ".").replace(/\s/g, "")) || 0;

// ───────── Orders ─────────
export async function setOrderStatus(id: number, status: OrderStatus) {
  if (status === "cancelled") {
    must(await db().rpc("cancel_order", { p_order_id: id }));
  } else {
    must(await db().from("orders").update({ status }).eq("id", id).neq("status", "cancelled"));
  }
  revalidatePath("/", "layout");
}

export async function updateOrderMoney(id: number, f: FormData) {
  const order = must(await db().from("orders").select("items_total").eq("id", id).single()) as { items_total: number };
  const discount = numf(f, "discount");
  const delivery_fee = numf(f, "delivery_fee");
  const delivery_cost = numf(f, "delivery_cost");
  must(await db().from("orders").update({
    discount, delivery_fee, delivery_cost,
    total: Math.max(Number(order.items_total) - discount, 0) + delivery_fee,
    source: str(f, "source") ?? "unknown",
    note: str(f, "note"),
  }).eq("id", id));
  revalidatePath("/", "layout");
}

export async function createManualOrder(f: FormData) {
  const items = JSON.parse(String(f.get("items") ?? "[]")) as { product_id: string; qty: number }[];
  const city = str(f, "city") ?? "";
  const s = await getSettings();
  const pickup = f.get("pickup") === "on";
  const q = deliveryQuote(s, city);
  const fee = f.get("delivery_fee") !== null && String(f.get("delivery_fee")) !== "" ? numf(f, "delivery_fee") : pickup ? 0 : q.customer_pays;
  const { data, error } = await db().rpc("create_order", {
    p: {
      channel: str(f, "channel") ?? "manual",
      customer_handle: str(f, "customer_handle"),
      customer_name: str(f, "customer_name"),
      phone: str(f, "phone"),
      city,
      region_type: pickup ? "pickup" : classifyCity(city),
      address: str(f, "address"),
      delivery_method: pickup ? "pickup" : q.method,
      delivery_date: str(f, "delivery_date"),
      gift_note: str(f, "gift_note"),
      delivery_fee: fee,
      delivery_cost: numf(f, "delivery_cost"),
      discount: numf(f, "discount"),
      source: str(f, "source") ?? "unknown",
      created_by: "owner",
      note: str(f, "note"),
      items,
    },
  });
  if (error) return { error: humanError(error.message) };
  revalidatePath("/", "layout");
  redirect(`/orders/${(data as { id: number }).id}`);
}

function humanError(m: string): string {
  if (m.includes("OUT_OF_STOCK")) {
    const [, name, left] = m.match(/OUT_OF_STOCK:(.*?):(\d+)/) ?? [];
    return `Недостаточно на складе: «${name}» осталось ${left} шт.`;
  }
  if (m.includes("NO_ITEMS")) return "Добавьте хотя бы один товар.";
  if (m.includes("STOCK_WOULD_BE_NEGATIVE")) return "Остаток не может быть меньше нуля.";
  return m;
}

// ───────── Products ─────────
export async function saveProduct(id: string | null, f: FormData) {
  let photo_url = str(f, "photo_url");
  const file = f.get("photo") as File | null;
  if (file && file.size > 0) photo_url = await uploadPhoto(file);

  const row = {
    name: str(f, "name") ?? "Без названия",
    name_ky: str(f, "name_ky"),
    description: str(f, "description"),
    description_ky: str(f, "description_ky"),
    price: numf(f, "price"),
    cost_price: numf(f, "cost_price"),
    packaging_cost: numf(f, "packaging_cost"),
    low_stock_threshold: numf(f, "low_stock_threshold"),
    active: f.get("active") === "on",
    sort: numf(f, "sort"),
    photo_url,
    updated_at: new Date().toISOString(),
  };
  if (id) {
    must(await db().from("products").update(row).eq("id", id));
  } else {
    must(await db().from("products").insert({ ...row, stock: Math.max(0, Math.round(numf(f, "stock"))) }));
  }
  revalidatePath("/", "layout");
  redirect("/products");
}

async function uploadPhoto(file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${crypto.randomUUID()}.${ext}`;
  const bucket = db().storage.from("products");
  const { error } = await bucket.upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "image/jpeg" });
  if (error) throw new Error(`Не удалось загрузить фото: ${error.message}`);
  return bucket.getPublicUrl(path).data.publicUrl;
}

export async function adjustStock(productId: string, delta: number, reason: "restock" | "correction", note?: string) {
  const { error } = await db().rpc("adjust_stock", { p_product_id: productId, p_delta: delta, p_reason: reason, p_note: note ?? null });
  if (error) return { error: humanError(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteProduct(id: string) {
  // Keep sales history: products with orders are hidden instead of deleted.
  const used = await db().from("order_items").select("id", { count: "exact", head: true }).eq("product_id", id);
  if (used.count) must(await db().from("products").update({ active: false }).eq("id", id));
  else must(await db().from("products").delete().eq("id", id));
  revalidatePath("/", "layout");
  redirect("/products");
}

// ───────── Expenses ─────────
export async function addExpense(f: FormData) {
  must(await db().from("expenses").insert({
    spent_on: str(f, "spent_on"),
    category: str(f, "category") ?? "other",
    platform: str(f, "platform"),
    campaign: str(f, "campaign"),
    amount: numf(f, "amount"),
    ad_reach: numf(f, "ad_reach") || null,
    ad_clicks: numf(f, "ad_clicks") || null,
    ad_messages: numf(f, "ad_messages") || null,
    note: str(f, "note"),
  }));
  revalidatePath("/", "layout");
}

export async function deleteExpense(id: number) {
  must(await db().from("expenses").delete().eq("id", id));
  revalidatePath("/", "layout");
}

// ───────── Settings ─────────
export async function saveSettingsForm(f: FormData) {
  const patch: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (typeof def === "boolean") patch[key] = f.get(key) === "on";
    else if (!f.has(key)) continue;
    else if (typeof def === "number") patch[key] = numf(f, key);
    else patch[key] = String(f.get(key) ?? "").trim();
  }
  if (typeof patch.owner_whatsapp === "string") patch.owner_whatsapp = patch.owner_whatsapp.replace(/\D/g, "");
  await saveSettings(patch as Partial<Settings>);
  revalidatePath("/", "layout");
}

export async function setBotMode(mode: Settings["bot_mode"]) {
  await saveSettings({ bot_mode: mode });
  revalidatePath("/", "layout");
}

// ───────── Conversations ─────────
export async function setConversationPause(id: string, hours: number | null) {
  const until = hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
  must(await db().from("conversations").update({ bot_paused_until: until, ...(hours ? {} : { needs_human: false }) }).eq("id", id));
  revalidatePath("/", "layout");
}

export async function resolveConversation(id: string) {
  must(await db().from("conversations").update({ needs_human: false }).eq("id", id));
  revalidatePath("/", "layout");
}

// ───────── Session ─────────
export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
