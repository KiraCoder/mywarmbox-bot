"use client";

import { useState } from "react";
import type { Product } from "@/lib/types";
import { deleteProduct, saveProduct } from "@/app/(crm)/actions";

const n = (v: string) => Number(v.replace(",", ".").replace(/\s/g, "")) || 0;
const fmt = (v: number) => `${Math.round(v).toLocaleString("ru-RU")} с`;

export function ProductForm({ product }: { product: Product | null }) {
  const [price, setPrice] = useState(String(product?.price ?? ""));
  const [cost, setCost] = useState(String(product?.cost_price ?? ""));
  const [pack, setPack] = useState(String(product?.packaging_cost ?? "0"));
  const unitCost = n(cost) + n(pack);
  const profit = n(price) - unitCost;
  const margin = n(price) ? profit / n(price) : 0;

  return (
    <form action={saveProduct.bind(null, product?.id ?? null)} className="space-y-4">
      <input type="hidden" name="photo_url" value={product?.photo_url ?? ""} />
      <div className="card space-y-3">
        <label className="block"><span className="label">Название (рус)</span><input name="name" required defaultValue={product?.name} className="field" /></label>
        <label className="block"><span className="label">Название (кыргызча)</span><input name="name_ky" defaultValue={product?.name_ky ?? ""} className="field" /></label>
        <label className="block"><span className="label">Что внутри (рус) — бот рассказывает клиентам</span><textarea name="description" rows={3} defaultValue={product?.description ?? ""} className="field" /></label>
        <label className="block"><span className="label">Что внутри (кыргызча, необязательно)</span><textarea name="description_ky" rows={3} defaultValue={product?.description_ky ?? ""} className="field" /></label>
        <label className="block"><span className="label">Фото</span>
          {product?.photo_url && <img src={product.photo_url} alt="" className="mb-2 h-28 w-28 rounded-xl object-cover" />}
          <input name="photo" type="file" accept="image/*" className="block w-full text-[14px] text-text-2 file:mr-3 file:rounded-lg file:border-0 file:bg-surface-2 file:px-3 file:py-2 file:text-text" />
        </label>
      </div>

      <div className="card space-y-3">
        <span className="font-semibold">Юнит-экономика</span>
        <div className="grid grid-cols-3 gap-2">
          <label><span className="label">Цена</span><input name="price" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} className="field" /></label>
          <label><span className="label">Наполнение</span><input name="cost_price" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className="field" /></label>
          <label><span className="label">Упаковка</span><input name="packaging_cost" inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} className="field" /></label>
        </div>
        <div className="tabnum grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-center text-[13px]">
          <div><div className="text-text-2">Себестоимость</div><div className="text-[16px] font-bold">{fmt(unitCost)}</div></div>
          <div><div className="text-text-2">Прибыль/шт</div><div className={`text-[16px] font-bold ${profit < 0 ? "text-bad" : "text-good"}`}>{fmt(profit)}</div></div>
          <div><div className="text-text-2">Маржа</div><div className="text-[16px] font-bold">{(margin * 100).toFixed(0)}%</div></div>
        </div>
        <p className="text-[12px] text-text-2">Реклама и прочие расходы учитываются отдельно (раздел «Расходы») и вычитаются в чистой прибыли.</p>
      </div>

      <div className="card grid grid-cols-3 gap-2">
        {!product && <label><span className="label">Остаток</span><input name="stock" inputMode="numeric" defaultValue="0" className="field" /></label>}
        <label><span className="label">«Мало» при ≤</span><input name="low_stock_threshold" inputMode="numeric" defaultValue={product?.low_stock_threshold ?? 2} className="field" /></label>
        <label><span className="label">Порядок</span><input name="sort" inputMode="numeric" defaultValue={product?.sort ?? 0} className="field" /></label>
        <label className="col-span-3 flex items-center gap-2 pt-1"><input name="active" type="checkbox" defaultChecked={product?.active ?? true} className="h-5 w-5 accent-[var(--accent)]" /> Показывать боту (в продаже)</label>
      </div>

      <button className="btn-primary w-full">Сохранить</button>
      {product && (
        <button formAction={deleteProduct.bind(null, product.id)} formNoValidate className="btn-danger w-full"
          onClick={(e) => { if (!confirm("Удалить бокс? Если по нему были заказы, он будет просто скрыт.")) e.preventDefault(); }}>
          Удалить
        </button>
      )}
    </form>
  );
}
