"use server";

import { headers } from "next/headers";
import { db, must } from "@/lib/db";
import { sendPush } from "@/lib/push";

export async function savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("Bad subscription");
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  must(await db().from("push_subscriptions").upsert({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, user_agent: ua }));
}

export async function removePushSubscription(endpoint: string) {
  must(await db().from("push_subscriptions").delete().eq("endpoint", endpoint));
}

export async function sendTestPush(): Promise<number> {
  return sendPush({ title: "🎁 MyWarmBox", body: "Уведомления работают! Сюда будут приходить заказы и отчёты.", url: "/" });
}
