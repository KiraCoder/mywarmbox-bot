import Link from "next/link";
import { STATUS, STATUS_TONE } from "@/lib/labels";

export function PageHeader({ title, back, action }: { title: string; back?: string; action?: React.ReactNode }) {
  return (
    <header className="mb-4 flex items-center gap-2">
      {back && (
        <Link href={back} className="-ml-2 rounded-full p-2 text-text-2" aria-label="Назад">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
      )}
      <h1 className="h1 flex-1 truncate">{title}</h1>
      {action}
    </header>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="card !p-3">
      <div className="text-[12px] font-medium text-text-2">{label}</div>
      <div className={`tabnum mt-0.5 text-[20px] font-bold leading-tight ${tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : ""}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-text-2">{sub}</div>}
    </div>
  );
}

/** ▲12% / ▼5% with an arrow, so meaning never depends on color alone. */
export function Delta({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value == null) return <span className="text-text-2">—</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  return (
    <span className={`tabnum font-semibold ${good ? "text-good" : "text-bad"}`}>
      {up ? "▲" : "▼"} {Math.abs(Math.round(value * 100))}%
    </span>
  );
}

export function StatusChip({ status }: { status: string }) {
  return <span className={`chip ${STATUS_TONE[status] ?? ""}`}>{STATUS[status] ?? status}</span>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="card text-center text-text-2">{children}</div>;
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="h2">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
