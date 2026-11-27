"use client";

import { useState, useTransition } from "react";
import { adjustStock } from "@/app/(crm)/actions";

export function StockControl({ id, stock }: { id: string; stock: number }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const change = (delta: number, reason: "restock" | "correction") =>
    start(async () => { const r = await adjustStock(id, delta, reason); setErr(r && "error" in r ? r.error ?? null : null); });
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" aria-label="Минус один" className="btn-ghost !h-9 !w-9 !p-0" disabled={pending || stock === 0} onClick={() => change(-1, "correction")}>−</button>
      <span className={`tabnum w-10 text-center text-[17px] font-bold ${stock === 0 ? "text-bad" : ""}`}>{stock}</span>
      <button type="button" aria-label="Плюс один" className="btn-ghost !h-9 !w-9 !p-0" disabled={pending} onClick={() => change(1, "restock")}>+</button>
      <button type="button" className="btn-ghost !h-9 !px-2.5 !py-0 text-[13px]" disabled={pending}
        onClick={() => { const v = prompt("Сколько пришло на склад?"); const n = Math.round(Number(v)); if (n > 0) change(n, "restock"); }}>
        Приход
      </button>
      {err && <span className="text-[12px] text-bad">{err}</span>}
    </div>
  );
}
