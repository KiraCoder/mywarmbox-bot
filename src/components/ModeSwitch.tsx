"use client";

import { useTransition } from "react";
import { setBotMode } from "@/app/(crm)/actions";
import { MODE } from "@/lib/labels";

export function ModeSwitch({ mode }: { mode: string }) {
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Режим бота">
        {Object.entries(MODE).map(([k, m]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} disabled={pending}
            onClick={() => start(() => setBotMode(k as "auto"))}
            className={`rounded-lg py-2 text-[13px] font-semibold transition ${mode === k ? "bg-surface text-accent shadow-sm" : "text-text-2"}`}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-text-2">{MODE[mode]?.hint}</p>
    </div>
  );
}
