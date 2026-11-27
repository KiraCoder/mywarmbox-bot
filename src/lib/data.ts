import "server-only";
import { db, must } from "./db";
import { computeMetrics, type PeriodMetrics } from "./economics";
import { addDays, startOfBishkekDay } from "./time";
import type { Conversation, Expense, Order, Product } from "./types";
import { WAREHOUSES, type Warehouse } from "./warehouse";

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

export const PRODUCT_SELECT = "*, product_stock(warehouse, stock)";

export async function listProducts(opts: { activeOnly?: boolean } = {}): Promise<Product[]> {
  let q = db().from("products").select(PRODUCT_SELECT).order("sort").order("name");
  if (opts.activeOnly) q = q.eq("active", true);
  return (must(await q) as RawProduct[]).map(normalizeProduct);
}

type RawProduct = Omit<Product, "stock_by"> & { product_stock?: { warehouse: Warehouse; stock: number }[] };

/** Numbers come back from Postgres as strings; stock comes from the per-warehouse rows. */
export function normalizeProduct(p: RawProduct): Product {
  const stock_by = { bishkek: 0, osh: 0 };
  for (const r of p.product_stock ?? []) stock_by[r.warehouse] = Number(r.stock);
  const { product_stock: _omit, ...rest } = p;
  void _omit;
  return {
    ...rest,
    price: Number(p.price), cost_price: Number(p.cost_price), packaging_cost: Number(p.packaging_cost),
    stock_by, stock: stock_by.bishkek + stock_by.osh,
  };
}

export interface LowStockRow { product: Product; warehouse: Warehouse; stock: number }

/** Boxes at or below their "мало" level, per warehouse. */
export async function lowStock(): Promise<LowStockRow[]> {
  const all = await listProducts({ activeOnly: true });
  return WAREHOUSES.flatMap((w) =>
    all.filter((p) => p.stock_by[w] <= p.low_stock_threshold).map((p) => ({ product: p, warehouse: w, stock: p.stock_by[w] })),
  );
}
