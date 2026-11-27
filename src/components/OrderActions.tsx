"use client";

import { useTransition } from "react";
import { setOrderStatus } from "@/app/(crm)/actions";
import type { OrderStatus } from "@/lib/types";

/**
 * New order = boxes are reserved (taken off "available" stock).
 *  ✅ Отправлен → the sale is final, stock stays down.
 *  ❌ Отменён   → the reservation is released, boxes go back to available.
 */
export function OrderActions({ id, status, compact }: { id: number; status: OrderStatus; compact?: boolean }) {
  const [pending, start] = useTransition();
  const ship = () => start(() => setOrderStatus(id, "shipped"));
  const cancel = () => {
    const msg = status === "shipped" || status === "delivered"
      ? "Отменить уже отправленный заказ? Боксы вернутся на склад (например, возврат)."
      : "Клиент отменил заказ? Резерв снимется, боксы снова будут свободны.";
    if (confirm(msg)) start(() => setOrderStatus(id, "cancelled"));
  };
  const size = compact ? "!py-2 text-[14px]" : "";

  if (status === "cancelled") return compact ? null : <p className="text-[14px] text-text-2">Заказ отменён, резерв снят — боксы вернулись на склад.</p>;

  if (status === "new" || status === "confirmed") {
    return (
      <div className="space-y-2">
        {!compact && <p className="text-[13px] text-text-2">Боксы зарезервированы. Когда отправите заказ — нажмите «Отправлен». Если клиент передумал — «Отменён», и боксы вернутся в свободный остаток.</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className={`btn-primary ${size}`} disabled={pending} onClick={ship}>✅ Отправлен</button>
          <button className={`btn-danger ${size}`} disabled={pending} onClick={cancel}>❌ Отменён</button>
        </div>
      </div>
    );
  }

  if (compact) return null;
  return (
    <div className="grid gap-2">
      {status === "shipped" && <button className="btn-primary" disabled={pending} onClick={() => start(() => setOrderStatus(id, "delivered"))}>📦 Доставлен</button>}
      <button className="btn-ghost" disabled={pending} onClick={cancel}>Возврат / отмена (вернуть боксы на склад)</button>
    </div>
  );
}
