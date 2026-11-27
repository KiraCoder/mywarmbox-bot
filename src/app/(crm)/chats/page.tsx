import Link from "next/link";
import { db, must } from "@/lib/db";
import { CHANNEL } from "@/lib/labels";
import { formatDateTimeRu, isFuture } from "@/lib/time";
import type { Conversation } from "@/lib/types";
import { Empty, PageHeader } from "@/components/ui";

export default async function ChatsPage() {
  const rows = must(await db().from("conversations")
    .select("id,channel,external_id,username,display_name,language,bot_paused_until,needs_human,last_customer_message_at,last_message_preview,order_count")
    .order("needs_human", { ascending: false })
    .order("last_customer_message_at", { ascending: false, nullsFirst: false }).limit(100)) as Conversation[];
  return (
    <>
      <PageHeader title="Чаты" />
      <p className="mb-3 text-[13px] text-text-2">Все диалоги бота в Instagram и WhatsApp. Ответьте клиенту сами в приложении — бот увидит это и замолчит в этом чате.</p>
      {rows.length === 0 ? <Empty>Пока нет диалогов</Empty> : (
        <ul className="space-y-2">
          {rows.map((c) => {
            const paused = isFuture(c.bot_paused_until);
            return (
              <li key={c.id}>
                <Link href={`/chats/${c.id}`} className={`card flex gap-3 ${c.needs_human ? "!border-bad/50" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span className="truncate">{c.username ? `@${c.username}` : c.display_name ?? `+${c.external_id}`}</span>
                      <span className="chip bg-surface-2 text-text-2">{CHANNEL[c.channel]}</span>
                      <span className="chip bg-surface-2 text-text-2">{c.language === "ky" ? "KG" : "RU"}</span>
                    </div>
                    <div className="truncate text-[13px] text-text-2">{c.last_message_preview}</div>
                  </div>
                  <div className="shrink-0 text-right text-[12px] text-text-2">
                    {c.last_customer_message_at && <div>{formatDateTimeRu(c.last_customer_message_at)}</div>}
                    {c.needs_human ? <span className="chip bg-bad-soft text-bad">менеджер</span> : paused ? <span className="chip bg-warn-soft text-warn">бот на паузе</span> : c.order_count ? <span className="chip bg-good-soft text-good">заказ</span> : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
