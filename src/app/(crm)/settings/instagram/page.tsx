import { db } from "@/lib/db";
import { igDiagnose } from "@/lib/channels/instagram";
import { formatDateTimeRu } from "@/lib/time";
import { PageHeader, Section } from "@/components/ui";
import { SubscribeButton } from "@/components/SubscribeButton";
import { PollingToggle } from "@/components/PollingToggle";
import { saveInstagramIds } from "./actions";

export const dynamic = "force-dynamic";

export default async function InstagramPage({ searchParams }: { searchParams: Promise<{ check?: string }> }) {
  // Each Meta check uses the app's hourly request limit, so it runs only on request.
  const { check } = await searchParams;
  const [diag, last, lastMsg, pollRows] = await Promise.all([
    check ? igDiagnose() : Promise.resolve(null),
    db().from("settings").select("value").eq("key", "ig_last_webhook").maybeSingle(),
    db().from("messages").select("created_at, conversations!inner(channel)").eq("role", "customer").eq("conversations.channel", "instagram").order("id", { ascending: false }).limit(1).maybeSingle(),
    db().from("settings").select("key,value").in("key", ["ig_polling", "ig_last_poll", "ig_api_usage"]),
  ]);
  const pollMap = new Map((pollRows.data ?? []).map((r) => [r.key as string, r.value]));
  const pollingOn = pollMap.get("ig_polling") === true;
  const lastPoll = pollMap.get("ig_last_poll") as { at: string; ok: boolean; found?: number; error?: string } | undefined;
  const usage = pollMap.get("ig_api_usage") as { pct: number; at: string } | undefined;
  const hook = last.data?.value as { at: string; status: string } | undefined;

  return (
    <>
      <PageHeader title="Подключение Instagram" back="/more" />
      <p className="mb-3 text-[13px] text-text-2">Проверка связи бота с Instagram прямо на сервере. Если что-то красное — отправьте скриншот этой страницы разработчику.</p>

      {diag ? (
        <div className="card space-y-2 text-[14px]">
          {diag.steps.map((s) => (
            <div key={s.name} className="flex gap-2">
              <span className={s.ok ? "text-good" : "text-bad"}>{s.ok ? "✓" : "✗"}</span>
              <div className="min-w-0"><div className="font-semibold">{s.name}</div><div className="break-words text-text-2">{s.detail}</div></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card space-y-2 text-[14px]">
          <p className="text-text-2">Проверка тратит часовой лимит запросов к Meta, поэтому запускается только по кнопке. Нажимайте, когда что-то не работает.</p>
          <a href="/settings/instagram?check=1" className="btn-ghost w-full">🔍 Проверить связь с Meta</a>
        </div>
      )}

      <Section title="Вебхуки (сообщения от Meta)">
        <div className="card space-y-1 text-[14px]">
          <div>Последний вызов от Meta: {hook ? <b>{formatDateTimeRu(hook.at)} · {hook.status === "ok" ? "подпись верна ✓" : "НЕВЕРНАЯ ПОДПИСЬ ✗ (проверьте IG_APP_SECRET = App Secret из App settings → Basic)"}</b> : <b className="text-bad">ещё не было</b>}</div>
          <div>Последнее сообщение клиента в базе: {lastMsg.data ? <b>{formatDateTimeRu(lastMsg.data.created_at as string)}</b> : <b>нет</b>}</div>
        </div>
      </Section>

      <Section title="Проверка входящих (если Meta не присылает вебхуки)">
        <div className="card space-y-2 text-[14px]">
          <p className="text-[13px] text-text-2">У новых приложений Meta сообщения иногда не приходят через вебхук. Тогда бот сам проверяет директ каждые ~20 секунд и отвечает на новые сообщения.</p>
          <div>Статус: <b className={pollingOn ? "text-good" : "text-text-2"}>{pollingOn ? "включено" : "выключено"}</b></div>
          <div>Последняя проверка: {lastPoll ? <b className={lastPoll.ok ? "" : "text-bad"}>{formatDateTimeRu(lastPoll.at)} · {lastPoll.ok ? `новых сообщений: ${lastPoll.found ?? 0}` : `ошибка: ${lastPoll.error}`}</b> : <b>ещё не было</b>}</div>
          <div>Лимит Meta использован: {usage ? <b className={usage.pct > 85 ? "text-bad" : usage.pct > 60 ? "text-warn" : "text-good"}>{usage.pct}%</b> : <b>нет данных</b>}{usage && <span className="text-text-2"> · {formatDateTimeRu(usage.at)}</span>}</div>
          <p className="text-[12px] text-text-2">Активный чат — проверка каждые 30 с, тишина — 90 с; при 60%+ лимита — 2 мин, при 85%+ — 5 мин.</p>
          <PollingToggle on={pollingOn} />
        </div>
      </Section>

      <Section title="Подписка">
        <div className="card space-y-2">
          <p className="text-[13px] text-text-2">Подписывает страницу и Instagram-аккаунт на сообщения для приложения бота. Нажмите один раз после настройки вебхука в Meta.</p>
          <SubscribeButton />
        </div>
      </Section>

      <Section title="ID вручную (если не найдены)">
        <form action={saveInstagramIds} className="card grid gap-3">
          <label><span className="label">Facebook Page ID</span><input name="ig_page_id" inputMode="numeric" defaultValue={diag?.ctx?.pageId ?? ""} className="field" /></label>
          <label><span className="label">Instagram account ID</span><input name="ig_account_id" inputMode="numeric" defaultValue={diag?.ctx?.igId ?? ""} className="field" /></label>
          <button className="btn-ghost">Сохранить ID</button>
        </form>
      </Section>
    </>
  );
}
