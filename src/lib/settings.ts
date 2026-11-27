import "server-only";
import { db, must } from "./db";
import type { RegionWarehouse, Warehouse } from "./warehouse";

/**
 * Bot modes the owner can switch from the CRM (or by WhatsApp command):
 *  - auto:    bot answers questions AND takes orders (stock goes down automatically)
 *  - consult: bot answers questions; when a customer wants to buy it collects the
 *             details and hands the chat to the owner (no stock change)
 *  - away:    like auto, but tells customers orders are delivered from `away_until_text`
 *  - off:     bot is silent; owner gets a WhatsApp ping about new chats
 */
export type BotMode = "auto" | "consult" | "away" | "off";
export type BotModel = "claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5";
export const BOT_MODELS: { id: BotModel; label: string }[] = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5 — самый дешёвый" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 — баланс цены и качества" },
  { id: "claude-opus-5-5", label: "Opus 5.5 — самый умный, дороже" },
];

export interface Settings {
  business_name: string;
  business_about: string;
  bot_mode: BotMode;
  away_until_text: string;
  custom_instructions: string;
  payment_methods: string;
  working_hours: string;
  pickup_address: string;
  // Delivery: Yandex charges by distance inside cities, so we quote ranges, not fixed fees.
  city_fee_min: number;       // Bishkek / Osh by Yandex
  city_fee_max: number;
  region_fee_min: number;     // other regions by courier
  region_fee_max: number;
  same_day_cutoff: string;    // e.g. "16:00"
  region_courier_name: string;
  region_delivery_days: string;
  delivery_notes: string;
  // Packaging cost depends on the warehouse that packs the box (Osh packs in-house)
  packaging_paid_bishkek: boolean;
  packaging_paid_osh: boolean;
  // Where orders to other regions ship from
  region_warehouse: RegionWarehouse;
  // Owner
  owner_whatsapp: string;          // digits only, e.g. 996555123456
  notify_new_orders: boolean;
  notify_handoffs: boolean;
  notify_low_stock: boolean;       // alert when a warehouse runs low after an order
  owner_takeover_hours: number;    // bot stays quiet this long after owner writes in a chat
  // Claude model per chat language (cheaper model where quality is good enough)
  model_ru: BotModel;
  model_ky: BotModel;
  daily_report: boolean;
  weekly_report: boolean;
  wa_template_alert: string;       // approved template name with one {{1}} body variable
  wa_template_lang: string;
}

export const DEFAULT_SETTINGS: Settings = {
  business_name: "MyWarmBox",
  business_about:
    "Мы собираем подарочные боксы (present boxes) для любого повода: дни рождения, праздники, благодарность, романтика. Доставка по всему Кыргызстану.",
  bot_mode: "auto",
  away_until_text: "",
  custom_instructions: "",
  payment_methods: "Mbank, Optima, О!Деньги или перевод по номеру — реквизиты отправит менеджер после подтверждения заказа.",
  working_hours: "Ежедневно 10:00–21:00",
  pickup_address: "",
  city_fee_min: 150,
  city_fee_max: 500,
  region_fee_min: 350,
  region_fee_max: 400,
  same_day_cutoff: "17:00",
  region_courier_name: "экспресс-курьер",
  region_delivery_days: "1–2 дня",
  delivery_notes: "",
  packaging_paid_bishkek: true,
  packaging_paid_osh: false,
  region_warehouse: "nearest",
  owner_whatsapp: "",
  notify_new_orders: true,
  notify_handoffs: true,
  notify_low_stock: true,
  owner_takeover_hours: 12,
  model_ru: "claude-haiku-5-5",
  model_ky: "claude-sonnet-5-5",
  daily_report: true,
  weekly_report: true,
  wa_template_alert: "",
  wa_template_lang: "ru",
};

export async function getSettings(): Promise<Settings> {
  const rows = must(await db().from("settings").select("key,value")) as { key: string; value: unknown }[];
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out as unknown as Settings;
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const rows = Object.entries(patch)
    .filter(([k]) => k in DEFAULT_SETTINGS)
    .map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
  if (rows.length) must(await db().from("settings").upsert(rows));
}

/** Whether the box's packaging cost applies to an order packed in this warehouse. */
export function packagingPaid(s: Pick<Settings, "packaging_paid_bishkek" | "packaging_paid_osh">, warehouse: Warehouse): boolean {
  return warehouse === "osh" ? s.packaging_paid_osh : s.packaging_paid_bishkek;
}
