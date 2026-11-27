import "server-only";
import { db, must } from "./db";
import { computeMetrics, type PeriodMetrics } from "./economics";
import { addDays, startOfBishkekDay } from "./time";
import type { Conversation, Expense, Order, Product } from "./types";

/** Load everything for [from, to] (Bishkek dates, inclusive) and compute metrics. */
export async function loadMetrics(from: string, to: string): Promise<PeriodMetrics> {
  const start = startOfBishkekDay(from).toISOString();
  const end = startOfBishkekDay(addDays(to, 1)).toISOString();
  const [orders, expenses, conversations] = await Promise.all([
    db().from("orders").select("*, order_items(*)").gte("created_at", start).lt("created_at", end),
    db().from("expenses").select("*").gte("spent_on", from).lte("spent_on", to),
    db().from("conversations").select("channel, created_at").gte("created_at", start).lt("created_at", end),
  ]);
  return computeMetrics({
    from, to,
    orders: must(orders) as Order[],
    expenses: must(expenses) as Expense[],
    conversations: must(conversations) as Pick<Conversation, "channel" | "created_at">[],
  });
}

export async function listProducts(opts: { activeOnly?: boolean } = {}): Promise<Product[]> {
  let q = db().from("products").select("*").order("sort").order("name");
  if (opts.activeOnly) q = q.eq("active", true);
  return (must(await q) as Product[]).map(normalizeProduct);
}

export function normalizeProduct(p: Product): Product {
  return { ...p, price: Number(p.price), cost_price: Number(p.cost_price), packaging_cost: Number(p.packaging_cost) };
}

export async function lowStock(): Promise<Product[]> {
  const all = await listProducts({ activeOnly: true });
  return all.filter((p) => p.stock <= p.low_stock_threshold);
}
