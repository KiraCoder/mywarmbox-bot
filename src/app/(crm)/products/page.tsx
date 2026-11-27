import Link from "next/link";
import { listProducts, reservedStock } from "@/lib/data";
import { unitEconomics } from "@/lib/economics";
import { som, pct } from "@/lib/money";
import { Empty, PageHeader } from "@/components/ui";
import { StockControl } from "@/components/StockControl";
import { getSettings, packagingPaid } from "@/lib/settings";
import { WAREHOUSES, type Warehouse } from "@/lib/warehouse";

export default async function ProductsPage() {
  const [products, reserved] = await Promise.all([listProducts(), reservedStock()]);
  const settings = await getSettings();
  // Value per warehouse: packaging only counts where the shop pays for it.
  const unitCost = (p: (typeof products)[number], w: Warehouse) => p.cost_price + (packagingPaid(settings, w) ? p.packaging_cost : 0);
  const stockValue = products.reduce((s, p) => s + WAREHOUSES.reduce((t, w) => t + p.stock_by[w] * unitCost(p, w), 0), 0);
  const potential = products.reduce((s, p) => s + WAREHOUSES.reduce((t, w) => t + p.stock_by[w] * (p.price - unitCost(p, w)), 0), 0);
  const units = Object.fromEntries(WAREHOUSES.map((w) => [w, products.reduce((s, p) => s + p.stock_by[w], 0)])) as Record<Warehouse, number>;
  return (
    <>
      <PageHeader title="Товары и склад" action={<Link href="/products/new" className="btn-primary !px-3 !py-2 text-[14px]">+ Бокс</Link>} />
      <div className="mb-4 grid grid-cols-2 gap-2 text-[13px]">
        <div className="card !p-3"><div className="text-text-2">Склад по себестоимости</div><div className="tabnum text-[18px] font-bold">{som(stockValue)}</div><div className="tabnum text-text-2">Бишкек {units.bishkek} шт · Ош {units.osh} шт</div></div>
        <div className="card !p-3"><div className="text-text-2">Прибыль, если всё продать</div><div className="tabnum text-[18px] font-bold">{som(potential)}</div></div>
      </div>
      {products.length === 0 ? (
        <Empty>Добавьте первый бокс: цена, себестоимость и остаток. Бот берёт ассортимент отсюда.</Empty>
      ) : (
        <ul className="space-y-2">
          {products.map((p) => {
            const u = unitEconomics(p);
            return (
              <li key={p.id} className={`card ${p.active ? "" : "opacity-60"}`}>
                <Link href={`/products/${p.id}`} className="flex gap-3">
                  {p.photo_url ? <img src={p.photo_url} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" /> : <div className="h-14 w-14 shrink-0 rounded-xl bg-surface-2" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{p.name}{!p.active && " · скрыт"}</div>
                    <div className="tabnum text-[13px] text-text-2">цена {som(u.price)} · себест. {som(u.unitCost)}{p.packaging_cost > 0 ? ` (упак. ${som(p.packaging_cost)})` : ""}</div>
                    <div className={`tabnum text-[13px] font-semibold ${u.unitProfit < 0 ? "text-bad" : "text-good"}`}>прибыль {som(u.unitProfit)} · маржа {pct(u.margin)}</div>
                    {p.packaging_cost > 0 && <div className="tabnum text-[12px] text-text-2">со склада Ош (своя упаковка): {som(u.price - p.cost_price)}</div>}
                  </div>
                </Link>
                <div className="mt-3 space-y-2 border-t border-border pt-3">
                  {WAREHOUSES.map((w) => <StockControl key={w} id={p.id} warehouse={w} stock={p.stock_by[w]} low={p.low_stock_threshold} reserved={reserved.get(p.id)?.[w] ?? 0} />)}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
