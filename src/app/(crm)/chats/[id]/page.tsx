import Link from "next/link";
import { notFound } from "next/navigation";
import { db, must } from "@/lib/db";
import { CHANNEL } from "@/lib/labels";
import { som } from "@/lib/money";
import { formatDateTimeRu, isFuture } from "@/lib/time";
import type { Conversation, Order } from "@/lib/types";
import { PageHeader, Section, StatusChip } from "@/components/ui";
import { ChatControls } from "@/components/ChatControls";

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db().from("conversations").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const c = data as Conversation;
  const [msgs, orders] = await Promise.all([
    db().from("messages").select("id,role,text,media,created_at").eq("conversation_id", id).order("id", { ascending: false }).limit(150),
    db().from("orders").select("id,total,status,created_at").eq("conversation_id", id).order("id", { ascending: false }),
  ]);
  const messages = (must(msgs) as { id: number; role: string; text: string | null; media: unknown; created_at: string }[]).reverse();
  const paused = isFuture(c.bot_paused_until);
  const open = c.channel === "instagram" && c.username ? `https://instagram.com/${c.username}` : c.channel === "whatsapp" ? `https://wa.me/${c.external_id}` : null;

  return (
    <>
      <PageHeader title={c.username ? `@${c.username}` : c.display_name ?? `+${c.external_id}`} back="/chats" />
      <div className="mb-3 flex flex-wrap gap-1.5 text-[13px]">
        <span className="chip bg-surface-2 text-text-2">{CHANNEL[c.channel]}</span>
        <span className="chip bg-surface-2 text-text-2">{c.language === "ky" ? "Кыргызча" : "Русский"}</span>
        {paused && <span className="chip bg-warn-soft text-warn">бот на паузе до {formatDateTimeRu(c.bot_paused_until!)}</span>}
        {c.needs_human && <span className="chip bg-bad-soft text-bad">нужен менеджер</span>}
      </div>
      <ChatControls id={c.id} paused={paused} needsHuman={c.needs_human} />
      {open && <a href={open} target="_blank" className="btn-ghost mt-2 w-full">Открыть в {CHANNEL[c.channel]}</a>}

      {(must(orders) as Order[]).length > 0 && (
        <Section title="Заказы">
          <ul className="space-y-2">
            {(must(orders) as Order[]).map((o) => (
              <li key={o.id}><Link href={`/orders/${o.id}`} className="card flex justify-between"><span>#{o.id}</span><span className="flex items-center gap-2"><span className="tabnum">{som(Number(o.total))}</span><StatusChip status={o.status} /></span></Link></li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Переписка">
        <ul className="space-y-2">
          {messages.map((m) => (
            <li key={m.id} className={`flex ${m.role === "customer" ? "justify-start" : "justify-end"}`}>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[15px] ${m.role === "customer" ? "rounded-bl-md bg-surface border border-border" : m.role === "owner" ? "rounded-br-md bg-warn-soft" : "rounded-br-md bg-accent-soft"}`}>
                <div className="mb-0.5 text-[11px] font-semibold text-text-2">{m.role === "customer" ? "Клиент" : m.role === "owner" ? "Вы" : "Бот"} · {formatDateTimeRu(m.created_at)}</div>
                {m.text || (m.media ? "📷 фото" : "")}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
