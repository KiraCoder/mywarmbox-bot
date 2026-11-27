"use client";

import { useActionState, useState } from "react";
import { createManualOrder } from "@/app/(crm)/actions";
import { CHANNEL, SOURCE } from "@/lib/labels";

type P = { id: string; name: string; price: number; stock_by: { bishkek: number; osh: number } };
const stockLabel = (p: P) => `Бш ${p.stock_by.bishkek} · Ош ${p.stock_by.osh}`;
const fmt = (n: number) => `${Math.round(n).toLocaleString("ru-RU")} с`;

export function NewOrderForm({ products }: { products: P[] }) {
  const [items, setItems] = useState<{ product_id: string; qty: number }[]>([]);
  const [state, action, pending] = useActionState(async (_: unknown, f: FormData) => createManualOrder(f), undefined);
  const byId = new Map(products.map((p) => [p.id, p]));
  const total = items.reduce((s, i) => s + (byId.get(i.product_id)?.price ?? 0) * i.qty, 0);

  const add = (id: string) => {
    if (!id) return;
    setItems((cur) => cur.some((i) => i.product_id === id) ? cur.map((i) => i.product_id === id ? { ...i, qty: i.qty + 1 } : i) : [...cur, { product_id: id, qty: 1 }]);
  };

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <div className="card space-y-2">
        <span className="label">Товары</span>
        {items.map((i) => {
          const p = byId.get(i.product_id)!;
          return (
            <div key={i.product_id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{p.name}<span className="ml-1 text-[12px] text-text-2">({stockLabel(p)})</span></span>
              <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={() => setItems((c) => c.map((x) => x.product_id === i.product_id ? { ...x, qty: x.qty - 1 } : x).filter((x) => x.qty > 0))}>−</button>
              <span className="tabnum w-6 text-center font-semibold">{i.qty}</span>
              <button type="button" className="btn-ghost !px-3 !py-1.5" onClick={() => add(i.product_id)}>+</button>
            </div>
          );
        })}
        <select className="field" value="" onChange={(e) => add(e.target.value)}>
          <option value="">+ Добавить бокс…</option>
          {products.map((p) => <option key={p.id} value={p.id} disabled={p.stock_by.bishkek + p.stock_by.osh === 0}>{p.name} — {fmt(p.price)} ({stockLabel(p)})</option>)}
        </select>
        <div className="flex justify-between pt-1 font-semibold"><span>Товары</span><span className="tabnum">{fmt(total)}</span></div>
      </div>

      <div className="card grid grid-cols-2 gap-3">
        <label className="col-span-2"><span className="label">Со склада</span>
          <select name="warehouse" className="field" defaultValue="auto">
            <option value="auto">Авто: по городу доставки</option>
            <option value="bishkek">Бишкек</option>
            <option value="osh">Ош</option>
          </select>
        </label>
        <label><span className="label">Канал</span>
          <select name="channel" className="field" defaultValue="instagram">{Object.entries(CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label><span className="label">@ник / контакт</span><input name="customer_handle" className="field" /></label>
        <label><span className="label">Получатель</span><input name="customer_name" className="field" /></label>
        <label><span className="label">Телефон</span><input name="phone" type="tel" className="field" /></label>
        <label><span className="label">Город</span><input name="city" className="field" defaultValue="Бишкек" /></label>
        <label className="flex items-end gap-2 pb-3"><input name="pickup" type="checkbox" className="h-5 w-5 accent-[var(--accent)]" /> Самовывоз</label>
        <label className="col-span-2"><span className="label">Адрес</span><input name="address" className="field" /></label>
        <label><span className="label">Когда доставить</span><input name="delivery_date" className="field" placeholder="завтра до 18:00" /></label>
        <label><span className="label">Источник</span>
          <select name="source" className="field" defaultValue="unknown">{Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label><span className="label">Доставка (клиент)</span><input name="delivery_fee" inputMode="decimal" className="field" placeholder="0 — уточнить позже" /></label>
        <label><span className="label">Доставка (мы)</span><input name="delivery_cost" inputMode="decimal" className="field" defaultValue="0" /></label>
        <label><span className="label">Скидка</span><input name="discount" inputMode="decimal" className="field" defaultValue="0" /></label>
        <label className="col-span-2"><span className="label">Текст открытки</span><input name="gift_note" className="field" /></label>
        <label className="col-span-2"><span className="label">Заметка</span><textarea name="note" rows={2} className="field" /></label>
      </div>
      {state?.error && <p className="text-[14px] text-bad">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending || items.length === 0}>{pending ? "Сохраняем…" : "Создать заказ (склад −)"}</button>
    </form>
  );
}
