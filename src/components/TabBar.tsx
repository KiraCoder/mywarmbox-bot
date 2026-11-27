"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Сводка", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/orders", label: "Заказы", icon: "M6 7h12l-1 13H7L6 7zm3 0a3 3 0 016 0" },
  { href: "/products", label: "Товары", icon: "M4 8h16v12H4zM3 5h18v3H3zM12 5v15" },
  { href: "/chats", label: "Чаты", icon: "M4 5h16v11H8l-4 4V5z" },
  { href: "/more", label: "Ещё", icon: "M5 12h.01M12 12h.01M19 12h.01" },
];

export function TabBar({ attention }: { attention: number }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h) || (h === "/more" && /^\/(analytics|expenses|settings)/.test(path)));
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-2xl grid-cols-5">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active(t.href) ? "text-accent" : "text-text-2"}`}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={t.href === "/more" ? 3.5 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={t.icon} />
              </svg>
              {t.label}
              {t.href === "/chats" && attention > 0 && (
                <span className="absolute right-[22%] top-1 min-w-4 rounded-full bg-bad px-1 text-center text-[10px] leading-4 text-white">{attention}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
