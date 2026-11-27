"use client";

import { useState } from "react";

const fmt = (n: number) => `${Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ")} с`;

export interface DayPoint { label: string; full: string; a: number; b?: number }

/**
 * Vertical bars per day (one or two series). Tap or hover a day to read its values;
 * a table view is always available underneath.
 */
export function DailyBars({ data, aName, bName, height = 160 }: { data: DayPoint[]; aName: string; bName?: string; height?: number }) {
  const [sel, setSel] = useState<number | null>(null);
  const two = bName !== undefined;
  const values = data.flatMap((d) => (two ? [d.a, d.b ?? 0] : [d.a]));
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = max - min;
  const zeroY = (max / span) * height;
  const slot = 24;
  const W = data.length * slot;
  const barW = two ? 8 : 14;
  const pick = sel ?? data.length - 1;
  const cur = data[pick];
  const labelEvery = Math.ceil(data.length / 7);

  const bar = (v: number, x: number, color: string, key: string) => {
    const h = (Math.abs(v) / span) * height;
    const y = v >= 0 ? zeroY - h : zeroY;
    const r = Math.min(4, barW / 2, h);
    // 4px rounded data-end, square at the baseline
    const d = v >= 0
      ? `M${x},${zeroY} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${zeroY} Z`
      : `M${x},${zeroY} V${y + h - r} Q${x},${y + h} ${x + r},${y + h} H${x + barW - r} Q${x + barW},${y + h} ${x + barW},${y + h - r} V${zeroY} Z`;
    return h > 0.5 ? <path key={key} d={d} fill={color} /> : null;
  };

  return (
    <div>
      {/* Readout: values lead, names follow */}
      <div className="mb-2 flex min-h-[40px] flex-wrap items-end gap-x-4 gap-y-1 text-[13px]" aria-live="polite">
        <span className="text-text-2">{cur?.full}</span>
        <span className="flex items-center gap-1.5"><Key color="var(--series-1)" /><b className="tabnum text-text">{fmt(cur?.a ?? 0)}</b><span className="text-text-2">{aName}</span></span>
        {two && <span className="flex items-center gap-1.5"><Key color="var(--series-2)" /><b className="tabnum text-text">{fmt(cur?.b ?? 0)}</b><span className="text-text-2">{bName}</span></span>}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} role="img" aria-label={`${aName}${two ? ` и ${bName}` : ""} по дням`}>
          {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1={0} x2={W} y1={zeroY - t * (max / span) * height} y2={zeroY - t * (max / span) * height} stroke="var(--grid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {data.map((d, i) => {
            const x0 = i * slot + (slot - (two ? barW * 2 + 2 : barW)) / 2;
            return (
              <g key={d.full}>
                {sel === i && <rect x={i * slot} y={0} width={slot} height={height} fill="var(--surface-2)" />}
                {bar(d.a, x0, "var(--series-1)", "a")}
                {two && bar(d.b ?? 0, x0 + barW + 2, "var(--series-2)", "b")}
              </g>
            );
          })}
          <line x1={0} x2={W} y1={zeroY} y2={zeroY} stroke="var(--border)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Hit targets: the whole day column, bigger than the bars */}
        <div className="absolute inset-0 flex">
          {data.map((d, i) => (
            <button key={d.full} type="button" className="h-full flex-1 outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label={`${d.full}: ${aName} ${fmt(d.a)}${two ? `, ${bName} ${fmt(d.b ?? 0)}` : ""}`}
              onPointerEnter={(e) => e.pointerType === "mouse" && setSel(i)} onClick={() => setSel(i)} onFocus={() => setSel(i)} />
          ))}
        </div>
      </div>
      <div className="mt-1 flex text-[10px] text-text-2">
        {data.map((d, i) => <span key={d.full} className="flex-1 text-center">{i % labelEvery === 0 ? d.label : ""}</span>)}
      </div>
      {two && (
        <div className="mt-2 flex gap-4 text-[12px] text-text-2">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--series-1)" }} />{aName}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--series-2)" }} />{bName}</span>
        </div>
      )}
      <details className="mt-2 text-[13px]">
        <summary className="cursor-pointer text-text-2">Таблица</summary>
        <table className="tabnum mt-2 w-full">
          <thead><tr className="text-left text-text-2"><th className="py-1 font-medium">День</th><th className="text-right font-medium">{aName}</th>{two && <th className="text-right font-medium">{bName}</th>}</tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.full} className="border-t border-border"><td className="py-1">{d.full}</td><td className="text-right">{fmt(d.a)}</td>{two && <td className="text-right">{fmt(d.b ?? 0)}</td>}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Key({ color }: { color: string }) {
  return <span className="inline-block h-0.5 w-3 rounded" style={{ background: color }} />;
}
