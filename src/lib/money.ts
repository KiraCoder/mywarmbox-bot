/** Format a KGS amount: 12 500 с */
export function som(n: number | null | undefined): string {
  const v = Math.round(Number(n ?? 0));
  return `${v.toLocaleString("ru-RU").replace(/,/g, " ")} с`;
}

export function pct(n: number | null | undefined, digits = 0): string {
  if (n == null || !isFinite(n)) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

export const num = (v: unknown) => Number(v ?? 0) || 0;
