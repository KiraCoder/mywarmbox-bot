"use server";

import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/db";
import { igSubscribeWebhooks, type DiagStep } from "@/lib/channels/instagram";

export async function subscribeInstagram(): Promise<DiagStep[]> {
  const steps = await igSubscribeWebhooks();
  revalidatePath("/settings/instagram");
  return steps;
}

/** Save the Page / Instagram account IDs manually if the token can't discover them. */
export async function saveInstagramIds(f: FormData) {
  const rows = [
    ["ig_page_id", String(f.get("ig_page_id") ?? "").replace(/\D/g, "")],
    ["ig_account_id", String(f.get("ig_account_id") ?? "").replace(/\D/g, "")],
  ] as const;
  for (const [key, value] of rows) {
    if (value) must(await db().from("settings").upsert({ key, value, updated_at: new Date().toISOString() }));
    else must(await db().from("settings").delete().eq("key", key));
  }
  revalidatePath("/settings/instagram");
}
