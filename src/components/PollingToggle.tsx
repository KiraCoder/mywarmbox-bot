"use client";

import { useTransition } from "react";
import { setInstagramPolling } from "@/app/(crm)/settings/instagram/actions";

export function PollingToggle({ on }: { on: boolean }) {
  const [pending, start] = useTransition();
  return on ? (
    <button className="btn-ghost w-full" disabled={pending} onClick={() => start(() => setInstagramPolling(false))}>
      {pending ? "…" : "⏸ Выключить проверку входящих"}
    </button>
  ) : (
    <button className="btn-primary w-full" disabled={pending}
      onClick={() => confirm("Включить? Бот начнёт отвечать на НОВЫЕ сообщения в Instagram (старые переписки не трогает).") && start(() => setInstagramPolling(true))}>
      {pending ? "…" : "▶️ Включить проверку входящих"}
    </button>
  );
}
