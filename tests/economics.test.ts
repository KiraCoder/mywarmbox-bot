import { describe, expect, it } from "vitest";
import { computeMetrics, unitEconomics, change } from "@/lib/economics";
import type { Expense, Order } from "@/lib/types";

const order = (o: Partial<Order>): Order => ({
  id: 1, channel: "instagram", conversation_id: null, customer_handle: null, customer_name: null, phone: null,
  city: "Бишкек", region_type: "bishkek", address: null, delivery_method: "yandex", delivery_date: null, gift_note: null,
  delivery_fee: 250, delivery_cost: 0, discount: 0, items_total: 0, total: 0, cost_total: 0, status: "new",
  source: "unknown", created_by: "bot", warehouse: "bishkek", note: null, created_at: "2026-11-20T06:00:00Z", cancelled_at: null, order_items: [], ...o,
});
const exp = (e: Partial<Expense>): Expense => ({
  id: 1, spent_on: "2026-11-20", category: "ads", platform: "instagram", campaign: null, amount: 0,
  ad_reach: null, ad_clicks: null, ad_messages: null, note: null, created_at: "", ...e,
});

describe("unitEconomics", () => {
  it("computes cost, profit, margin and markup", () => {
    const u = unitEconomics({ price: 2500, cost_price: 1200, packaging_cost: 300 });
    expect(u.unitCost).toBe(1500);
    expect(u.unitProfit).toBe(1000);
    expect(u.margin).toBeCloseTo(0.4);
    expect(u.markup).toBeCloseTo(0.6667, 3);
  });
});

describe("computeMetrics", () => {
  const orders = [
    order({ id: 1, items_total: 5000, discount: 500, cost_total: 3000, delivery_fee: 250, total: 4750,
      order_items: [{ id: 1, order_id: 1, product_id: "a", product_name: "Box A", qty: 2, unit_price: 2500, unit_cost: 1500 }] }),
    order({ id: 2, channel: "whatsapp", region_type: "region", items_total: 3000, cost_total: 1800, delivery_cost: 350, total: 3000,
      created_at: "2026-11-21T10:00:00Z",
      order_items: [{ id: 2, order_id: 2, product_id: "b", product_name: "Box B", qty: 1, unit_price: 3000, unit_cost: 1800 }] }),
    order({ id: 3, status: "cancelled", items_total: 9999, cost_total: 5000, total: 9999 }),
  ];
  const expenses = [
    exp({ amount: 1000, ad_messages: 20 }),
    exp({ id: 2, category: "packaging", platform: null, amount: 200 }),
    exp({ id: 3, category: "purchase", platform: null, amount: 10000 }),
  ];
  const m = computeMetrics({
    from: "2026-11-20", to: "2026-11-21", orders, expenses,
    conversations: [
      { channel: "instagram", created_at: "" }, { channel: "instagram", created_at: "" },
      { channel: "instagram", created_at: "" }, { channel: "whatsapp", created_at: "" },
    ],
  });

  it("ignores cancelled orders in money but counts them", () => {
    expect(m.orders).toBe(2);
    expect(m.cancelled).toBe(1);
    expect(m.units).toBe(3);
  });
  it("computes revenue, COGS, gross and net profit", () => {
    expect(m.salesRevenue).toBe(4500 + 3000);
    expect(m.cogs).toBe(4800);
    expect(m.deliveryCost).toBe(350);
    expect(m.grossProfit).toBe(7500 - 4800 - 350);
    // purchases are NOT subtracted again
    expect(m.operatingExpenses).toBe(1200);
    expect(m.purchases).toBe(10000);
    expect(m.netProfit).toBe(2350 - 1200);
  });
  it("computes ads metrics and conversion", () => {
    expect(m.adSpend).toBe(1000);
    expect(m.roas).toBeCloseTo(7.5);
    expect(m.cac).toBe(500);
    expect(m.conversion).toBeCloseTo(0.5);
    expect(m.adsByPlatform.instagram.messages).toBe(20);
  });
  it("splits by channel, product, region and day", () => {
    expect(m.byChannel.instagram.orders).toBe(1);
    expect(m.byChannel.instagram.conversations).toBe(3);
    expect(m.byProduct[0].name).toBe("Box A");
    expect(m.byProduct[0].salesRevenue).toBe(4500);
    expect(m.byRegion.region.orders).toBe(1);
    expect(m.byWarehouse.bishkek.orders).toBe(2);
    expect(m.byDay).toHaveLength(2);
    expect(m.byDay[0].salesRevenue).toBe(4500);
    expect(m.byDay[1].grossProfit).toBe(3000 - 1800 - 350);
  });
  it("buckets days in Bishkek time (UTC+6)", () => {
    const late = computeMetrics({
      from: "2026-11-20", to: "2026-11-21",
      orders: [order({ items_total: 100, total: 100, created_at: "2026-11-20T19:30:00Z" })], // 01:30 on the 21st in Bishkek
      expenses: [], conversations: [],
    });
    expect(late.byDay[1].orders).toBe(1);
  });
  it("change() handles zero base", () => {
    expect(change(10, 0)).toBeNull();
    expect(change(15, 10)).toBeCloseTo(0.5);
  });
});
