import { dailyReport, weeklyReport } from "@/lib/reports";
import { bishkekDate } from "@/lib/time";
import { PageHeader } from "@/components/ui";
import Link from "next/link";

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ type?: string; date?: string }> }) {
  const { type = "daily", date } = await searchParams;
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : bishkekDate();
  const text = type === "weekly" ? await weeklyReport(day) : await dailyReport(day);
  return (
    <>
      <PageHeader title={type === "weekly" ? "Итоги недели" : "Итоги дня"} back="/" />
      <div className="mb-3 flex gap-2">
        <Link href={`/report?type=daily&date=${day}`} className={`chip !px-3 !py-1.5 text-[13px] ${type !== "weekly" ? "bg-accent text-accent-ink" : "bg-surface-2 text-text-2"}`}>День</Link>
        <Link href={`/report?type=weekly&date=${day}`} className={`chip !px-3 !py-1.5 text-[13px] ${type === "weekly" ? "bg-accent text-accent-ink" : "bg-surface-2 text-text-2"}`}>Неделя</Link>
      </div>
      <div className="card whitespace-pre-wrap text-[15px] leading-relaxed">{text}</div>
      <Link href="/analytics" className="btn-ghost mt-3 w-full">Подробная аналитика</Link>
    </>
  );
}
