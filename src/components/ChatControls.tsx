"use client";

import { useTransition } from "react";
import { resolveConversation, setConversationPause } from "@/app/(crm)/actions";

export function ChatControls({ id, paused, needsHuman }: { id: string; paused: boolean; needsHuman: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="grid grid-cols-2 gap-2">
      {paused
        ? <button className="btn-primary col-span-2" disabled={pending} onClick={() => start(() => setConversationPause(id, null))}>Вернуть бота в этот чат</button>
        : <>
            <button className="btn-ghost" disabled={pending} onClick={() => start(() => setConversationPause(id, 24))}>Пауза бота 24 ч</button>
            <button className="btn-ghost" disabled={pending} onClick={() => start(() => setConversationPause(id, 24 * 365))}>Выключить навсегда</button>
          </>}
      {needsHuman && <button className="btn-ghost col-span-2" disabled={pending} onClick={() => start(() => resolveConversation(id))}>Вопрос решён ✓</button>}
    </div>
  );
}
