"use client";

import { useState, useTransition } from "react";
import { subscribeInstagram } from "@/app/(crm)/settings/instagram/actions";
import type { DiagStep } from "@/lib/channels/instagram";

export function SubscribeButton() {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<DiagStep[] | null>(null);
  return (
    <div className="space-y-2">
      <button className="btn-primary w-full" disabled={pending} onClick={() => start(async () => setRes(await subscribeInstagram()))}>
        {pending ? "Подписываем…" : "Подписать на сообщения"}
      </button>
      {res && (
        <ul className="space-y-1 text-[13px]">
          {res.map((s) => <li key={s.name} className={s.ok ? "text-good" : "text-bad"}>{s.ok ? "✓" : "✗"} {s.name}: {s.detail}</li>)}
        </ul>
      )}
    </div>
  );
}
