import Link from "next/link";
import { loadMetrics } from "@/lib/data";
import { change } from "@/lib/economics";
import { som, pct } from "@/lib/money";
import { CHANNEL, EXPENSE, REGION, SOURCE } from "@/lib/labels";
import { addDays, bishkekDate, formatDateRu } from "@/lib/time";
import { Delta, PageHeader, Section, Stat } from "@/components/ui";
import { DailyBars } from "@/components/charts";
import { HBars } from "@/components/HBars";
import { WAREHOUSE_LABEL, type Warehouse } from "@/lib/warehouse";
import { db } from "@/lib/db";
import { USD_TO_KGS } from "@/lib/bot/pricing";
import { startOfBishkekDay } from "@/lib/time";

const PRESETS = [
  { k: "7", label: "7 дней" }, { k: "30", label: "30 дней" }, { k: "60", label: "2 мес" }, { k: "90", label: "3 мес" }, { k: "month", label: "Этот месяц" },
];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ p?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const today = bishkekDate();
  let from: string, to = today;
  if (sp.from && sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) { from = sp.from; to = sp.to; }
  else if (sp.p === "month") from = today.slice(0, 8) + "01";
  else from = addDays(today, -(Number(sp.p ?? 30) - 1));
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const active = sp.from ? "custom" : sp.p ?? "30";

  const [m, prev, runsRes] = await Promise.all([
    loadMetrics(from, to),
    loadMetrics(addDays(from, -days), addDays(from, -1)),
    db().from("bot_runs").select("cost_usd, model")
      .gte("created_at", startOfBishkekDay(from).toISOString())
      .lt("created_at", startOfBishkekDay(addDays(to, 1)).toISOString()),
  ]);
  const runs = (runsRes.data ?? []) as { cost_usd: number; model: string }[];
  const aiUsd = runs.reduce((t, r) => t + Number(r.cost_usd), 0);
  const aiPerReply = runs.length ? aiUsd / runs.length : 0;
  const models = [...new Set(runs.map((r) => r.model))].join(", ");
  const sub = (cur: number, p: number, invert?: boolean) => <>пред. {som(p)} · <Delta value={change(cur, p)} invert={invert} /></>;

  const channels = Object.entries(m.byChannel).filter(([, b]) => b.orders || b.conversations);

  return (
    <>
      <PageHeader title="Аналитика" back="/more" />
      <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1">
        {PRESETS.map((p) => (
          <Link key={p.k} href={`/analytics?p=${p.k}`} className={`chip shrink-0 !px-3 !py-1.5 text-[13px] ${active === p.k ? "bg-accent text-accent-ink" : "bg-surface-2 text-text-2"}`}>{p.label}</Link>
        ))}
      </div>
      <form className="mb-4 flex items-end gap-2">
        <label className="flex-1"><span className="label">С</span><input type="date" name="from" defaultValue={from} className="field !py-2" /></label>
        <label className="flex-1"><span className="label">По</span><input type="date" name="to" defaultValue={to} className="field !py-2" /></label>
        <button className="btn-ghost !py-2.5">OK</button>
      </form>
      <p className="mb-3 text-[13px] text-text-2">{formatDateRu(from)} – {formatDateRu(to)} · сравнение с предыдущими {days} дн.</p>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Выручка" value={som(m.salesRevenue)} sub={sub(m.salesRevenue, prev.salesRevenue)} />
        <Stat label="Чистая прибыль" value={som(m.netProfit)} tone={m.netProfit < 0 ? "bad" : "good"} sub={sub(m.netProfit, prev.netProfit)} />
        <Stat label="Заказы / боксы" value={`${m.orders} / ${m.units}`} sub={<>пред. {prev.orders} · <Delta value={change(m.orders, prev.orders)} /></>} />
        <Stat label="Средний чек" value={som(m.avgOrderValue)} sub={sub(m.avgOrderValue, prev.avgOrderValue)} />
        <Stat label="Валовая маржа" value={pct(m.grossMargin)} sub={`чистая ${pct(m.netMargin)}`} />
        <Stat label="Конверсия чат → заказ" value={pct(m.conversion)} sub={`${m.conversations} диалогов`} />
      </div>

      <Section title="Выручка и прибыль по дням">
        <div className="card">
          <DailyBars aName="Выручка" bName="Валовая прибыль"
            data={m.byDay.map((d) => ({ label: d.date.slice(8), full: formatDateRu(d.date), a: d.salesRevenue, b: d.grossProfit }))} />
        </div>
      </Section>

      <Section title="P&L за период">
        <div className="card tabnum divide-y divide-border !py-1 text-[15px]">
          {[
            ["Выручка (товары − скидки)", som(m.salesRevenue)],
            ["Себестоимость боксов", `−${som(m.cogs)}`],
            ["Доставка за наш счёт", `−${som(m.deliveryCost)}`],
            ["Валовая прибыль", som(m.grossProfit)],
            ["Расходы (реклама и пр.)", `−${som(m.operatingExpenses)}`],
          ].map(([k, v]) => <div key={k} className="flex justify-between py-2"><span className="text-text-2">{k}</span><span>{v}</span></div>)}
          <div className={`flex justify-between py-2 font-bold ${m.netProfit < 0 ? "text-bad" : "text-good"}`}><span>Чистая прибыль</span><span>{som(m.netProfit)}</span></div>
          {m.purchases > 0 && <div className="flex justify-between py-2 text-[13px] text-text-2"><span>Закупки товара (денежный поток)</span><span>{som(m.purchases)}</span></div>}
          {m.cancelled > 0 && <div className="flex justify-between py-2 text-[13px] text-text-2"><span>Отменённых заказов</span><span>{m.cancelled}</span></div>}
        </div>
      </Section>

      <Section title="Реклама">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Потрачено" value={som(m.adSpend)} />
          <Stat label="ROAS" value={m.roas != null ? `${m.roas.toFixed(1)}x` : "—"} sub="выручка на 1 сом" />
          <Stat label="Цена заказа" value={m.cac != null ? som(m.cac) : "—"} sub="реклама / заказы" />
        </div>
        {Object.keys(m.adsByPlatform).length > 0 && (
          <div className="card mt-2 overflow-x-auto">
            <table className="tabnum w-full text-[14px]">
              <thead><tr className="text-left text-text-2"><th className="py-1 font-medium">Площадка</th><th className="text-right font-medium">Сумма</th><th className="text-right font-medium">Охват</th><th className="text-right font-medium">Клики</th><th className="text-right font-medium">Переписки</th><th className="text-right font-medium">Цена переп.</th></tr></thead>
              <tbody>
                {Object.entries(m.adsByPlatform).map(([k, a]) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1.5">{CHANNEL[k] ?? k}</td><td className="text-right">{som(a.spend)}</td><td className="text-right">{a.reach || "—"}</td>
                    <td className="text-right">{a.clicks || "—"}</td><td className="text-right">{a.messages || "—"}</td><td className="text-right">{a.messages ? som(a.spend / a.messages) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[12px] text-text-2">Добавляйте расходы на рекламу в «Расходах», а бот отмечает в заказе, пришёл ли клиент с рекламы.</p>
      </Section>

      <Section title="ИИ-бот (расход Claude)">
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Ответов бота" value={String(runs.length)} />
          <Stat label="Потрачено" value={`$${aiUsd.toFixed(2)}`} sub={`≈ ${som(aiUsd * USD_TO_KGS)}`} />
          <Stat label="За 1 ответ" value={`$${aiPerReply.toFixed(3)}`} sub={`≈ ${som(aiPerReply * USD_TO_KGS)}`} />
        </div>
        {models && <p className="mt-2 text-[12px] text-text-2">Модель: {models}. Курс ≈ {USD_TO_KGS} с за $1. Точные списания — в console.anthropic.com.</p>}
      </Section>

      <Section title="Каналы">
        <div className="card overflow-x-auto">
          <table className="tabnum w-full text-[14px]">
            <thead><tr className="text-left text-text-2"><th className="py-1 font-medium">Канал</th><th className="text-right font-medium">Чаты</th><th className="text-right font-medium">Заказы</th><th className="text-right font-medium">Конв.</th><th className="text-right font-medium">Выручка</th></tr></thead>
            <tbody>
              {channels.length === 0 && <tr><td colSpan={5} className="py-2 text-text-2">Нет данных</td></tr>}
              {channels.map(([k, b]) => (
                <tr key={k} className="border-t border-border">
                  <td className="py-1.5">{CHANNEL[k]}</td><td className="text-right">{b.conversations}</td><td className="text-right">{b.orders}</td>
                  <td className="text-right">{b.conversations ? pct(b.orders / b.conversations) : "—"}</td><td className="text-right">{som(b.salesRevenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Боксы">
        <div className="card">
          <HBars format={som} rows={m.byProduct.map((p) => ({ label: p.name, value: p.salesRevenue, sub: `${p.units} шт · приб. ${som(p.grossProfit)}` }))} />
        </div>
      </Section>

      <Section title="Склады">
        <div className="card">
          <HBars format={som} rows={Object.entries(m.byWarehouse).map(([k, b]) => ({ label: `Склад ${WAREHOUSE_LABEL[k as Warehouse] ?? k}`, value: b.salesRevenue, sub: `${b.orders} зак. · приб. ${som(b.grossProfit)}` })).sort((a, b) => b.value - a.value)} />
        </div>
      </Section>

      <Section title="Города">
        <div className="card">
          <HBars format={(n) => `${n} зак.`} rows={Object.entries(m.byRegion).map(([k, b]) => ({ label: REGION[k] ?? k, value: b.orders, sub: som(b.salesRevenue) })).sort((a, b) => b.value - a.value)} />
        </div>
      </Section>

      <Section title="Откуда клиенты">
        <div className="card">
          <HBars format={(n) => `${n} зак.`} rows={Object.entries(m.bySource).map(([k, b]) => ({ label: SOURCE[k] ?? k, value: b.orders, sub: som(b.salesRevenue) })).sort((a, b) => b.value - a.value)} />
        </div>
      </Section>

      <Section title="Расходы по категориям">
        <div className="card">
          <HBars format={som} rows={Object.entries(m.expensesByCategory).map(([k, v]) => ({ label: EXPENSE[k] ?? k, value: v })).sort((a, b) => b.value - a.value)} empty="Расходов нет" />
        </div>
      </Section>
    </>
  );
}
