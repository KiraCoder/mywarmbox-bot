"use client";

import { useState, useTransition } from "react";
import { adjustStock } from "@/app/(crm)/actions";
import { WAREHOUSE_LABEL, type Warehouse } from "@/lib/warehouse";

/** Stock of one box in one warehouse, with −1 / +1 / «Приход» buttons. */
export function StockControl({ id, warehouse, stock, low, reserved = 0 }: { id: string; warehouse: Warehouse; stock: number; low: number; reserved?: number }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const change = (delta: number, reason: "restock" | "correction") =>
    start(async () => { const r = await adjustStock(id, warehouse, delta, reason); setErr(r && "error" in r ? r.error ?? null : null); });
  const isLow = stock <= low;
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-16 text-[13px] text-text-2">
        {WAREHOUSE_LABEL[warehouse]}
        {isLow && <span className={`block text-[11px] font-semibold ${stock === 0 ? "text-bad" : "text-warn"}`}>{stock === 0 ? "нет" : "мало"}</span>}
        {reserved > 0 && <span className="block text-[11px] font-semibold text-accent">резерв {reserved}</span>}
      </span>
      <button type="button" aria-label={`${WAREHOUSE_LABEL[warehouse]}: минус один`} className="btn-ghost !h-9 !w-9 !p-0" disabled={pending || stock === 0} onClick={() => change(-1, "correction")}>−</button>
      <span className={`tabnum w-10 text-center text-[17px] font-bold ${stock === 0 ? "text-bad" : isLow ? "text-warn" : ""}`}>{stock}</span>
      <button type="button" aria-label={`${WAREHOUSE_LABEL[warehouse]}: плюс один`} className="btn-ghost !h-9 !w-9 !p-0" disabled={pending} onClick={() => change(1, "restock")}>+</button>
      <button type="button" className="btn-ghost !h-9 !px-2.5 !py-0 text-[13px]" disabled={pending}
        onClick={() => { const v = prompt(`Сколько пришло на склад ${WAREHOUSE_LABEL[warehouse]}?`); const n = Math.round(Number(v)); if (n > 0) change(n, "restock"); }}>
        Приход
      </button>
      {err && <span className="text-[12px] text-bad">{err}</span>}
    </div>
  );
}
