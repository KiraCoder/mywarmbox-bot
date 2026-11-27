import Link from "next/link";
import { db, must } from "@/lib/db";
import { som } from "@/lib/money";
import { CHANNEL, STATUS } from "@/lib/labels";
import { formatDateTimeRu } from "@/lib/time";
import type { Order } from "@/lib/types";
import { Empty, PageHeader, StatusChip } from "@/components/ui";
import { OrderActions } from "@/components/OrderActions";

const FILTERS = ["active", "new", "confirmed", "shipped", "delivered", "cancelled", "all"] as const;
const FILTER_LABEL: Record<string, string> = { active: "В работе", all: "Все", ...STATUS };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ s?: string; q?: string }> }) {
  const { s = "active", q } = await searchParams;
  let query = db().from("orders").select("*, order_items(product_name, qty)").order("id", { ascending: false }).limit(100);
  if (s === "active") query = query.in("status", ["new", "confirmed", "shipped"]);
  else if (s !== "all") query = query.eq("status", s);
  if (q) query = query.or(`customer_handle.ilike.%${q.replace(/[%,()]/g, "")}%,customer_name.ilike.%${q.replace(/[%,()]/g, "")}%,phone.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const orders = must(await query) as Order[];

  return (
    <>
      <PageHeader title="Заказы" action={<Link href="/orders/new" className="btn-primary !px-3 !py-2 text-[14px]">+ Новый</Link>} />
      <form className="mb-3">
        <input type="hidden" name="s" value={s} />
        <input name="q" defaultValue={q} placeholder="Поиск: @ник, имя, телефон" className="field" />
      </form>
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <Link key={f} href={`/orders?s=${f}`} className={`chip shrink-0 !px-3 !py-1.5 text-[13px] ${s === f ? "bg-accent text-accent-ink" : "bg-surface-2 text-text-2"}`}>
            {FILTER_LABEL[f]}
          </Link>
        ))}
      </div>
      {orders.length === 0 ? <Empty>Заказов нет</Empty> : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id} className="card">
              <Link href={`/orders/${o.id}`} className="block">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold">#{o.id} · {o.customer_handle ?? o.customer_name ?? "—"}</div>
                    <div className="text-[13px] text-text-2">{CHANNEL[o.channel]} · {o.city ?? "—"} · {formatDateTimeRu(o.created_at)}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tabnum font-semibold">{som(Number(o.total))}</div>
                    <StatusChip status={o.status} />
                  </div>
                </div>
                <div className="mt-1.5 truncate text-[13px]">{(o.order_items ?? []).map((i) => `${i.product_name} ×${i.qty}`).join(", ")}</div>
              </Link>
              {(o.status === "new" || o.status === "confirmed") && <div className="mt-3"><OrderActions id={o.id} status={o.status} compact /></div>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
