import "server-only";
import { db, must } from "./db";
import { notifyOwner } from "./notify";
import type { Settings } from "./settings";
import { WAREHOUSE_LABEL, type Warehouse } from "./warehouse";

/**
 * After an order: if any of its boxes dropped to the "мало" level in that warehouse,
 * send the owner one WhatsApp alert naming the warehouse.
 */
export async function alertLowStockAfterOrder(orderId: number, warehouse: Warehouse, settings: Settings): Promise<void> {
  if (!settings.notify_low_stock) return;
  const items = must(await db().from("order_items").select("product_id").eq("order_id", orderId)) as { product_id: string | null }[];
  const ids = items.map((i) => i.product_id).filter((x): x is string => Boolean(x));
  if (!ids.length) return;
  const rows = must(await db().from("product_stock")
    .select("stock, products(name, low_stock_threshold)")
    .eq("warehouse", warehouse).in("product_id", ids)) as unknown as { stock: number; products: { name: string; low_stock_threshold: number } }[];
  const low = rows.filter((r) => r.stock <= r.products.low_stock_threshold);
  if (!low.length) return;
  const lines = low.map((r) => `• ${r.products.name}: ${r.stock === 0 ? "закончился ❌" : `осталось ${r.stock} шт`}`);
  await notifyOwner(`⚠️ Склад ${WAREHOUSE_LABEL[warehouse]}: заканчивается\n${lines.join("\n")}`, { url: "/products", tag: `stock-${warehouse}` });
}
