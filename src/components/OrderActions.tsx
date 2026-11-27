"use client";

import { useTransition } from "react";
import { setOrderStatus } from "@/app/(crm)/actions";
import type { OrderStatus } from "@/lib/types";

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  new: { to: "confirmed", label: "Подтвердить (оплачен)" },
  confirmed: { to: "shipped", label: "Отправлен" },
  shipped: { to: "delivered", label: "Доставлен" },
};

export function OrderActions({ id, status }: { id: number; status: OrderStatus }) {
  const [pending, start] = useTransition();
  const next = NEXT[status];
  if (status === "cancelled") return <p className="text-[14px] text-text-2">Заказ отменён, товары возвращены на склад.</p>;
  return (
    <div className="grid gap-2">
      {next && <button className="btn-primary" disabled={pending} onClick={() => start(() => setOrderStatus(id, next.to))}>{next.label}</button>}
      {status !== "delivered" && (
        <button className="btn-danger" disabled={pending}
          onClick={() => confirm("Отменить заказ? Товары вернутся на склад.") && start(() => setOrderStatus(id, "cancelled"))}>
          Отменить заказ
        </button>
      )}
    </div>
  );
}
