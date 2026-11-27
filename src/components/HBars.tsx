/** Horizontal bars with the label and value always visible (works without JS, readable on a phone). */
export function HBars({ rows, format, empty = "Нет данных" }: {
  rows: { label: string; value: number; sub?: string }[];
  format: (n: number) => string;
  empty?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  if (!rows.length) return <p className="text-[14px] text-text-2">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[14px]">
            <span className="truncate">{r.label}</span>
            <span className="tabnum shrink-0 font-semibold">{format(r.value)}{r.sub && <span className="ml-1.5 font-normal text-text-2">{r.sub}</span>}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-2">
            <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (Math.abs(r.value) / max) * 100)}%`, background: "var(--series-1)" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
