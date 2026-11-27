/**
 * Unit economics and period analytics. Pure functions (no database access)
 * so they are easy to test and reuse for the CRM, the reports and the bot.
 *
 * Definitions used everywhere:
 *  - Sales revenue   = items total − discount (what we earn for the boxes; delivery fee
 *                      paid by the customer is passed through to Yandex/courier)
 *  - COGS            = cost of contents + packaging for each box sold
 *  - Gross profit    = sales revenue − COGS − delivery we paid ourselves
 *  - Operating costs = expenses in the period EXCEPT "purchase" (buying stock is already
 *                      counted in COGS when a box sells, so counting it again would double it)
 *  - Net profit      = gross profit − operating costs
 */
import type { Conversation, Expense, Order, OrderChannel } from "./types";
import { bishkekDate, dateRange } from "./time";

const n = (v: unknown) => Number(v ?? 0) || 0;

export function unitEconomics(p: { price: number; cost_price: number; packaging_cost: number }) {
  const price = n(p.price);
  const unitCost = n(p.cost_price) + n(p.packaging_cost);
  const unitProfit = price - unitCost;
  return {
    price,
    unitCost,
    unitProfit,
    margin: price > 0 ? unitProfit / price : 0,        // share of price that is profit
    markup: unitCost > 0 ? unitProfit / unitCost : 0,  // profit relative to cost
  };
}

export interface Bucket {
  orders: number;
  units: number;
  salesRevenue: number;
  cogs: number;
  grossProfit: number;
}

const emptyBucket = (): Bucket => ({ orders: 0, units: 0, salesRevenue: 0, cogs: 0, grossProfit: 0 });

export interface PeriodMetrics extends Bucket {
  from: string;
  to: string;
  cancelled: number;
  totalCollected: number;      // what customers paid incl. delivery fee
  deliveryCost: number;        // delivery we paid
  operatingExpenses: number;
  purchases: number;           // stock purchases (cash out, not in net profit)
  adSpend: number;
  netProfit: number;
  avgOrderValue: number;
  grossMargin: number;
  netMargin: number;
  roas: number | null;         // sales revenue per 1 som of ads
  cac: number | null;          // ad spend per order
  conversations: number;       // new chats in period
  conversion: number | null;   // bot-channel orders / new chats
  byChannel: Record<OrderChannel, Bucket & { conversations: number }>;
  byProduct: { name: string; units: number; salesRevenue: number; grossProfit: number }[];
  byRegion: Record<string, Bucket>;
  bySource: Record<string, Bucket>;
  byWarehouse: Record<string, Bucket>;
  byDay: { date: string; salesRevenue: number; grossProfit: number; netProfit: number; orders: number; expenses: number }[];
  expensesByCategory: Record<string, number>;
  adsByPlatform: Record<string, { spend: number; reach: number; clicks: number; messages: number }>;
}

export function computeMetrics(input: {
  from: string; // YYYY-MM-DD inclusive (Bishkek)
  to: string;
  orders: Order[];          // with order_items, created in range
  expenses: Expense[];      // spent_on in range
  conversations: Pick<Conversation, "channel" | "created_at">[]; // created in range
}): PeriodMetrics {
  const { from, to } = input;
  const live = input.orders.filter((o) => o.status !== "cancelled");

  const days = new Map(dateRange(from, to).map((d) => [d, { date: d, salesRevenue: 0, grossProfit: 0, netProfit: 0, orders: 0, expenses: 0 }]));
  const channels: OrderChannel[] = ["instagram", "whatsapp", "threads", "manual"];
  const byChannel = Object.fromEntries(channels.map((c) => [c, { ...emptyBucket(), conversations: 0 }])) as PeriodMetrics["byChannel"];
  const byRegion: Record<string, Bucket> = {};
  const bySource: Record<string, Bucket> = {};
  const byWarehouse: Record<string, Bucket> = {};
  const products = new Map<string, { name: string; units: number; salesRevenue: number; grossProfit: number }>();

  const total = emptyBucket();
  let deliveryCost = 0;
  let totalCollected = 0;

  for (const o of live) {
    const units = (o.order_items ?? []).reduce((s, i) => s + n(i.qty), 0);
    const sales = n(o.items_total) - n(o.discount);
    const gross = sales - n(o.cost_total) - n(o.delivery_cost);
    const add = (b: Bucket) => {
      b.orders += 1; b.units += units; b.salesRevenue += sales; b.cogs += n(o.cost_total); b.grossProfit += gross;
    };
    add(total);
    add(byChannel[o.channel] ?? (byChannel[o.channel] = { ...emptyBucket(), conversations: 0 }));
    add((byRegion[o.region_type ?? "unknown"] ??= emptyBucket()));
    add((bySource[o.source ?? "unknown"] ??= emptyBucket()));
    add((byWarehouse[o.warehouse ?? "bishkek"] ??= emptyBucket()));
    deliveryCost += n(o.delivery_cost);
    totalCollected += n(o.total);

    const day = days.get(bishkekDate(new Date(o.created_at)));
    if (day) { day.salesRevenue += sales; day.grossProfit += gross; day.orders += 1; }

    // Spread the order discount across items proportionally so product revenue adds up.
    const itemsTotal = n(o.items_total) || 1;
    for (const it of o.order_items ?? []) {
      const lineRevenue = n(it.unit_price) * n(it.qty);
      const share = lineRevenue / itemsTotal;
      const lineSales = lineRevenue - n(o.discount) * share;
      const p = products.get(it.product_name) ?? { name: it.product_name, units: 0, salesRevenue: 0, grossProfit: 0 };
      p.units += n(it.qty);
      p.salesRevenue += lineSales;
      p.grossProfit += lineSales - n(it.unit_cost) * n(it.qty) - n(o.delivery_cost) * share;
      products.set(it.product_name, p);
    }
  }

  const expensesByCategory: Record<string, number> = {};
  const adsByPlatform: PeriodMetrics["adsByPlatform"] = {};
  let operatingExpenses = 0, purchases = 0, adSpend = 0;
  for (const e of input.expenses) {
    const amt = n(e.amount);
    expensesByCategory[e.category] = (expensesByCategory[e.category] ?? 0) + amt;
    if (e.category === "purchase") { purchases += amt; continue; }
    operatingExpenses += amt;
    const day = days.get(e.spent_on);
    if (day) day.expenses += amt;
    if (e.category === "ads") {
      adSpend += amt;
      const k = e.platform ?? "other";
      const a = (adsByPlatform[k] ??= { spend: 0, reach: 0, clicks: 0, messages: 0 });
      a.spend += amt; a.reach += n(e.ad_reach); a.clicks += n(e.ad_clicks); a.messages += n(e.ad_messages);
    }
  }
  for (const d of days.values()) d.netProfit = d.grossProfit - d.expenses;

  for (const c of input.conversations) {
    if (byChannel[c.channel]) byChannel[c.channel].conversations += 1;
  }
  const botOrders = live.filter((o) => o.channel !== "manual").length;
  const netProfit = total.grossProfit - operatingExpenses;

  return {
    from, to,
    ...total,
    cancelled: input.orders.length - live.length,
    totalCollected,
    deliveryCost,
    operatingExpenses,
    purchases,
    adSpend,
    netProfit,
    avgOrderValue: total.orders ? total.salesRevenue / total.orders : 0,
    grossMargin: total.salesRevenue ? total.grossProfit / total.salesRevenue : 0,
    netMargin: total.salesRevenue ? netProfit / total.salesRevenue : 0,
    roas: adSpend > 0 ? total.salesRevenue / adSpend : null,
    cac: adSpend > 0 && total.orders > 0 ? adSpend / total.orders : null,
    conversations: input.conversations.length,
    conversion: input.conversations.length ? botOrders / input.conversations.length : null,
    byChannel,
    byProduct: [...products.values()].sort((a, b) => b.salesRevenue - a.salesRevenue),
    byRegion,
    bySource,
    byWarehouse,
    byDay: [...days.values()],
    expensesByCategory,
    adsByPlatform,
  };
}

/** Relative change, e.g. +0.25 for +25%. null when the base is zero. */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return (current - previous) / Math.abs(previous);
}
