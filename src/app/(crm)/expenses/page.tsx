import { db, must } from "@/lib/db";
import { som } from "@/lib/money";
import { EXPENSE } from "@/lib/labels";
import { addDays, bishkekDate, formatDateRu } from "@/lib/time";
import type { Expense } from "@/lib/types";
import { Empty, PageHeader, Section } from "@/components/ui";
import { addExpense, deleteExpense } from "../actions";

export default async function ExpensesPage() {
  const today = bishkekDate();
  const from = addDays(today, -60);
  const rows = must(await db().from("expenses").select("*").gte("spent_on", from).order("spent_on", { ascending: false }).order("id", { ascending: false })) as Expense[];
  const monthStart = today.slice(0, 8) + "01";
  const month = rows.filter((r) => r.spent_on >= monthStart);
  const monthTotal = month.reduce((s, r) => s + Number(r.amount), 0);

  return (
    <>
      <PageHeader title="Расходы" back="/more" />
      <form action={addExpense} className="card grid grid-cols-2 gap-3">
        <label><span className="label">Сумма, сом</span><input name="amount" inputMode="decimal" required className="field" /></label>
        <label><span className="label">Дата</span><input name="spent_on" type="date" defaultValue={today} className="field" /></label>
        <label><span className="label">Категория</span>
          <select name="category" className="field" defaultValue="ads">{Object.entries(EXPENSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label><span className="label">Площадка (для рекламы)</span>
          <select name="platform" className="field" defaultValue="instagram"><option value="">—</option><option value="instagram">Instagram</option><option value="threads">Threads</option><option value="whatsapp">WhatsApp</option><option value="other">Другое</option></select>
        </label>
        <label className="col-span-2"><span className="label">Кампания / комментарий</span><input name="campaign" className="field" placeholder="Например: «Новый год, Reels»" /></label>
        <details className="col-span-2">
          <summary className="cursor-pointer text-[14px] text-text-2">Результаты рекламы (из Ads Manager, необязательно)</summary>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <label><span className="label">Охват</span><input name="ad_reach" inputMode="numeric" className="field" /></label>
            <label><span className="label">Клики</span><input name="ad_clicks" inputMode="numeric" className="field" /></label>
            <label><span className="label">Переписки</span><input name="ad_messages" inputMode="numeric" className="field" /></label>
          </div>
        </details>
        <button className="btn-primary col-span-2">Добавить расход</button>
        <p className="col-span-2 text-[12px] text-text-2">«Закупка товара» не вычитается из чистой прибыли второй раз — себестоимость уже учтена в каждом проданном боксе.</p>
      </form>

      <Section title={`Этот месяц · ${som(monthTotal)}`}>
        {rows.length === 0 ? <Empty>Расходов пока нет</Empty> : (
          <ul className="card divide-y divide-border !py-1">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{EXPENSE[r.category]}{r.platform && r.category === "ads" ? ` · ${r.platform}` : ""}</div>
                  <div className="truncate text-[13px] text-text-2">{formatDateRu(r.spent_on)}{r.campaign ? ` · ${r.campaign}` : ""}</div>
                </div>
                <span className="tabnum font-semibold">{som(Number(r.amount))}</span>
                <form action={deleteExpense.bind(null, r.id)}><button aria-label="Удалить" className="p-1 text-text-2">✕</button></form>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
