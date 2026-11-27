import "server-only";
import { loadMetrics, lowStock } from "./data";
import { change, type PeriodMetrics } from "./economics";
import { som, pct } from "./money";
import { addDays, bishkekDate, formatDateRu } from "./time";
import { WAREHOUSES, WAREHOUSE_LABEL } from "./warehouse";

const CH: Record<string, string> = { instagram: "Instagram", whatsapp: "WhatsApp", threads: "Threads", manual: "Вручную" };

function arrow(c: number | null): string {
  if (c == null) return "";
  return ` (${c >= 0 ? "▲" : "▼"}${Math.abs(Math.round(c * 100))}%)`;
}

function body(m: PeriodMetrics, prev?: PeriodMetrics): string[] {
  const lines = [
    `🛍 Заказов: ${m.orders}${prev ? arrow(change(m.orders, prev.orders)) : ""}${m.cancelled ? ` · отменено ${m.cancelled}` : ""}`,
    `📦 Продано боксов: ${m.units}`,
    `💰 Выручка: ${som(m.salesRevenue)}${prev ? arrow(change(m.salesRevenue, prev.salesRevenue)) : ""}`,
    `🧾 Себестоимость: ${som(m.cogs)}`,
    `📈 Валовая прибыль: ${som(m.grossProfit)} (${pct(m.grossMargin)})`,
    `💸 Расходы: ${som(m.operatingExpenses)}${m.adSpend ? ` (реклама ${som(m.adSpend)})` : ""}`,
    `✅ Чистая прибыль: ${som(m.netProfit)}${prev ? arrow(change(m.netProfit, prev.netProfit)) : ""}`,
  ];
  if (m.orders) lines.push(`🧮 Средний чек: ${som(m.avgOrderValue)}`);
  lines.push(`💬 Новых диалогов: ${m.conversations}${m.conversion != null ? ` · конверсия в заказ ${pct(m.conversion)}` : ""}`);
  if (m.roas != null) lines.push(`🎯 ROAS: ${m.roas.toFixed(1)}x · цена заказа ${m.cac != null ? som(m.cac) : "—"}`);

  const ch = Object.entries(m.byChannel).filter(([, b]) => b.orders || b.conversations)
    .map(([k, b]) => `${CH[k]}: ${b.orders} зак. / ${b.conversations} чатов`);
  if (ch.length) lines.push("", "По каналам:", ...ch.map((s) => `• ${s}`));

  const top = m.byProduct.slice(0, 3);
  if (top.length) lines.push("", "Топ боксы:", ...top.map((p) => `• ${p.name} — ${p.units} шт, ${som(p.salesRevenue)}`));
  return lines;
}

async function stockLines(): Promise<string[]> {
  const low = await lowStock();
  if (!low.length) return [];
  const out: string[] = [];
  for (const w of WAREHOUSES) {
    const rows = low.filter((r) => r.warehouse === w);
    if (rows.length) out.push("", `⚠️ Заканчивается — склад ${WAREHOUSE_LABEL[w]}:`, ...rows.map((r) => `• ${r.product.name}: ${r.stock === 0 ? "нет" : `${r.stock} шт`}`));
  }
  return out;
}

export async function dailyReport(day: string = bishkekDate()): Promise<string> {
  const [m, prev] = await Promise.all([loadMetrics(day, day), loadMetrics(addDays(day, -1), addDays(day, -1))]);
  return [`📊 Итоги дня ${formatDateRu(day)}`, "", ...body(m, prev), ...(await stockLines())].join("\n");
}

export async function weeklyReport(lastDay: string = bishkekDate()): Promise<string> {
  const from = addDays(lastDay, -6);
  const [m, prev] = await Promise.all([loadMetrics(from, lastDay), loadMetrics(addDays(from, -7), addDays(lastDay, -7))]);
  const best = [...m.byDay].sort((a, b) => b.salesRevenue - a.salesRevenue)[0];
  const lines = [`📅 Итоги недели ${formatDateRu(from)} – ${formatDateRu(lastDay)}`, "", ...body(m, prev)];
  if (best && best.salesRevenue > 0) lines.push("", `⭐ Лучший день: ${formatDateRu(best.date)} — ${som(best.salesRevenue)}`);
  lines.push("", "(▲▼ — сравнение с прошлой неделей)");
  return [...lines, ...(await stockLines())].join("\n");
}
