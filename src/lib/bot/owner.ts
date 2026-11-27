import "server-only";
import { db, must } from "../db";
import { listProducts } from "../data";
import { som } from "../money";
import { dailyReport, weeklyReport } from "../reports";
import { saveSettings, type BotMode } from "../settings";
import { WAREHOUSES, WAREHOUSE_LABEL } from "../warehouse";
import { bishkekDate, startOfBishkekDay } from "../time";
import type { Order } from "../types";

const HELP = `Команды владельца 🤖
• отчет — итоги дня
• неделя — итоги недели
• склад — остатки
• заказы — заказы за сегодня
• бот вкл / бот выкл
• консультант — бот отвечает, заказы подтверждаете вы
• отпуск — бот принимает заказы, но предупреждает о дате доставки`;

/** Commands the owner sends from her own phone to the business WhatsApp number. */
export async function handleOwnerCommand(raw: string): Promise<string> {
  const t = raw.trim().toLowerCase().replace(/ё/g, "е");
  if (/^(отчет|итоги|report|день)/.test(t)) return dailyReport();
  if (/^(неделя|week)/.test(t)) return weeklyReport();
  if (/^(склад|остат|stock)/.test(t)) {
    const ps = await listProducts({ activeOnly: true });
    if (!ps.length) return "Товаров пока нет. Добавьте их в CRM.";
    return WAREHOUSES.map((w) =>
      `📦 Склад ${WAREHOUSE_LABEL[w]}:\n` +
      ps.map((p) => `${p.stock_by[w] <= p.low_stock_threshold ? "⚠️" : "•"} ${p.name}: ${p.stock_by[w]} шт`).join("\n"),
    ).join("\n\n");
  }
  if (/^(заказы|orders)/.test(t)) {
    const start = startOfBishkekDay(bishkekDate()).toISOString();
    const orders = must(await db().from("orders").select("*").gte("created_at", start).order("id")) as Order[];
    if (!orders.length) return "Сегодня заказов пока нет.";
    return "🛍 Заказы за сегодня:\n" + orders.map((o) => `#${o.id} ${o.customer_handle ?? ""} — ${som(Number(o.total))} · ${o.status}`).join("\n");
  }
  const modes: [RegExp, BotMode, string][] = [
    [/^(бот выкл|bot off|выкл)/, "off", "Бот выключен. Я буду присылать уведомления о новых сообщениях."],
    [/^(бот вкл|bot on|вкл)/, "auto", "Бот включён: отвечает и принимает заказы ✅"],
    [/^(консультант|consult)/, "consult", "Режим консультанта: бот отвечает, заказы подтверждаете вы."],
    [/^(отпуск|away)/, "away", "Режим «отпуск» включён. Укажите дату начала доставки в CRM → Настройки."],
  ];
  for (const [re, mode, msg] of modes) {
    if (re.test(t)) { await saveSettings({ bot_mode: mode }); return msg; }
  }
  return HELP;
}
