import Link from "next/link";
import { db, must } from "@/lib/db";
import { loadMetrics, lowStock } from "@/lib/data";
import { change } from "@/lib/economics";
import { som, pct } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { addDays, bishkekDate, formatDateRu, formatDateTimeRu } from "@/lib/time";
import { CHANNEL } from "@/lib/labels";
import type { Order } from "@/lib/types";
import { Delta, Section, Stat, StatusChip } from "@/components/ui";
import { DailyBars } from "@/components/charts";
import { ModeSwitch } from "@/components/ModeSwitch";
import { WAREHOUSE_LABEL } from "@/lib/warehouse";

export default async function Dashboard() {
  const today = bishkekDate();
  const [t, y, week, settings, low, fresh, attention] = await Promise.all([
    loadMetrics(today, today),
    loadMetrics(addDays(today, -1), addDays(today, -1)),
    loadMetrics(addDays(today, -13), today),
    getSettings(),
    lowStock(),
    db().from("orders").select("*").eq("status", "new").order("id", { ascending: false }).limit(5),
    db().from("conversations").select("id,channel,username,display_name,external_id,last_message_preview").eq("needs_human", true).limit(5),
  ]);
  const newOrders = must(fresh) as Order[];
  const needHuman = must(attention) as { id: string; channel: string; username: string | null; display_name: string | null; external_id: string; last_message_preview: string | null }[];

  return (
    <>
      <header className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-[13px] text-text-2">{formatDateRu(today)} · <Link href="/report" className="font-semibold text-accent">итоги дня</Link></p>
          <h1 className="h1">{settings.business_name}</h1>
        </div>
        <Link href="/orders/new" className="btn-primary !px-3 !py-2 text-[14px]">+ Заказ</Link>
      </header>

      <div className="card mb-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">Бот</span>
          <span className={`chip ${settings.bot_mode === "off" ? "bg-surface-2 text-text-2" : "bg-good-soft text-good"}`}>
            {settings.bot_mode === "off" ? "● выключен" : "● работает"}
          </span>
        </div>
        <ModeSwitch mode={settings.bot_mode} />
      </div>

      <h2 className="h2 mb-2">Сегодня</h2>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Заказы" value={String(t.orders)} sub={<>вчера {y.orders} · <Delta value={change(t.orders, y.orders)} /></>} />
        <Stat label="Выручка" value={som(t.salesRevenue)} sub={<>вчера {som(y.salesRevenue)}</>} />
        <Stat label="Чистая прибыль" value={som(t.netProfit)} tone={t.netProfit < 0 ? "bad" : undefined} sub={`расходы ${som(t.operatingExpenses)}`} />
        <Stat label="Диалоги → заказы" value={`${t.conversations} → ${t.orders}`} sub={`конверсия ${pct(t.conversion)}`} />
      </div>

      {needHuman.length > 0 && (
        <Section title="Нужен менеджер">
          <ul className="space-y-2">
            {needHuman.map((c) => (
              <li key={c.id}>
                <Link href={`/chats/${c.id}`} className="card flex items-center gap-3 !border-bad/40">
                  <span className="chip bg-bad-soft text-bad">!</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{c.username ? `@${c.username}` : c.display_name ?? `+${c.external_id}`} · {CHANNEL[c.channel]}</span>
                    <span className="block truncate text-[13px] text-text-2">{c.last_message_preview}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Новые заказы" action={<Link href="/orders" className="text-[14px] font-semibold text-accent">Все</Link>}>
        {newOrders.length ? (
          <ul className="space-y-2">
            {newOrders.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="card flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">#{o.id} · {o.customer_handle ?? o.customer_name}</span>
                    <span className="block text-[13px] text-text-2">{CHANNEL[o.channel]} · {o.city} · {formatDateTimeRu(o.created_at)}</span>
                  </span>
                  <span className="text-right">
                    <span className="tabnum block font-semibold">{som(Number(o.total))}</span>
                    <StatusChip status={o.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-[14px] text-text-2">Новых заказов нет.</p>}
      </Section>

      {low.length > 0 && (
        <Section title="Заканчивается" action={<Link href="/products" className="text-[14px] font-semibold text-accent">Склад</Link>}>
          <div className="card divide-y divide-border !py-1">
            {low.map((r) => (
              <div key={`${r.product.id}-${r.warehouse}`} className="flex justify-between gap-2 py-2.5 text-[15px]">
                <span className="min-w-0 truncate">{r.product.name}<span className="ml-1.5 chip bg-surface-2 text-text-2">{WAREHOUSE_LABEL[r.warehouse]}</span></span>
                <span className={`tabnum shrink-0 font-semibold ${r.stock === 0 ? "text-bad" : "text-warn"}`}>{r.stock === 0 ? "нет" : `${r.stock} шт`}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="14 дней" action={<Link href="/analytics" className="text-[14px] font-semibold text-accent">Аналитика</Link>}>
        <div className="card">
          <DailyBars
            aName="Выручка" bName="Валовая прибыль"
            data={week.byDay.map((d) => ({ label: d.date.slice(8), full: formatDateRu(d.date), a: d.salesRevenue, b: d.grossProfit }))}
          />
        </div>
      </Section>
    </>
  );
}
