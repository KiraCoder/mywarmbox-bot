"use client";

import { useEffect, useState, useTransition } from "react";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/app/(crm)/settings/push-actions";

function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "loading" | "unsupported" | "ios-not-installed" | "denied" | "off" | "on";

export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "ios-not-installed" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
      await savePushSubscription(sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } });
      setState("on");
      const n = await sendTestPush();
      setMsg(n > 0 ? "Готово! Сейчас придёт тестовое уведомление." : "Подписка сохранена, но тест не отправился. Попробуйте «Тест».");
    } catch (e) {
      setMsg(`Не получилось: ${(e as Error).message}`);
    }
  });

  const disable = () => start(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe(); }
    setState("off");
  });

  const test = () => start(async () => {
    const n = await sendTestPush();
    setMsg(n > 0 ? `Отправлено на ${n} устр.` : "Нет подписанных устройств.");
  });

  if (!publicKey) return <p className="text-[13px] text-bad">Уведомления не настроены на сервере (нет ключа VAPID).</p>;

  return (
    <div className="space-y-2 text-[14px]">
      {state === "loading" && <p className="text-text-2">Проверяем…</p>}
      {state === "ios-not-installed" && (
        <p className="rounded-xl bg-warn-soft p-3 text-warn">
          На iPhone уведомления работают только в установленном приложении. Откройте Safari → «Поделиться» → «На экран „Домой“», затем откройте CRM с иконки и нажмите эту кнопку там. Нужен iOS 16.4 или новее.
        </p>
      )}
      {state === "unsupported" && <p className="text-text-2">Этот браузер не поддерживает уведомления. Откройте CRM с иконки на экране «Домой» (iPhone, iOS 16.4+) или в Chrome.</p>}
      {state === "denied" && <p className="rounded-xl bg-bad-soft p-3 text-bad">Уведомления запрещены. iPhone: Настройки → Уведомления → WarmBox → Разрешить. Затем откройте приложение снова.</p>}
      {state === "off" && <button type="button" className="btn-primary w-full" disabled={pending} onClick={enable}>{pending ? "Включаем…" : "🔔 Включить уведомления на этом телефоне"}</button>}
      {state === "on" && (
        <div className="flex gap-2">
          <span className="flex-1 self-center font-semibold text-good">🔔 Уведомления включены</span>
          <button type="button" className="btn-ghost !px-3 !py-2" disabled={pending} onClick={test}>Тест</button>
          <button type="button" className="btn-ghost !px-3 !py-2" disabled={pending} onClick={disable}>Выкл</button>
        </div>
      )}
      {msg && <p className="text-[13px] text-text-2">{msg}</p>}
    </div>
  );
}
