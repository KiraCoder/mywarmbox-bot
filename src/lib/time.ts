/** Kyrgyzstan is UTC+6 all year (no daylight saving). */
export const TZ = "Asia/Bishkek";
const OFFSET_MS = 6 * 60 * 60 * 1000;

/** "YYYY-MM-DD" of the given instant in Bishkek time. */
export function bishkekDate(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of 00:00 Bishkek time on the given YYYY-MM-DD. */
export function startOfBishkekDay(ymd: string): Date {
  return new Date(new Date(`${ymd}T00:00:00Z`).getTime() - OFFSET_MS);
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of dates from..to. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function formatDateRu(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}.${m}.${y}`;
}

export function formatDateTimeRu(iso: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

export function isFuture(iso: string | null | undefined): boolean {
  return Boolean(iso && Date.parse(iso) > Date.now());
}
