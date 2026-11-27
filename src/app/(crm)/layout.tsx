import { TabBar } from "@/components/TabBar";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const { count } = await db().from("conversations").select("id", { count: "exact", head: true }).eq("needs_human", true);
  return (
    <>
      <main className="mx-auto max-w-2xl px-4 pb-28 pt-[max(env(safe-area-inset-top),16px)]">{children}</main>
      <TabBar attention={count ?? 0} />
    </>
  );
}
