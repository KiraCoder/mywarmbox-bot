import { describe, expect, it } from "vitest";
import { detectLanguage } from "@/lib/bot/language";
import { classifyCity, deliveryQuote } from "@/lib/bot/tools";
import { sanitize, trimHistory } from "@/lib/bot/agent";
import { DEFAULT_SETTINGS, packagingPaid } from "@/lib/settings";
import { warehouseFor } from "@/lib/warehouse";
import { splitMessage } from "@/lib/channels/meta";
import { parseInstagramWebhook } from "@/lib/channels/instagram";
import { parseWhatsAppWebhook } from "@/lib/channels/whatsapp";

describe("detectLanguage", () => {
  it.each([
    ["Саламатсызбы, бокс канча турат?", "ky"],
    ["Салам, жеткирүү барбы Нарынга?", "ky"],
    ["Бүгүн жеткиресизби?", "ky"],
    ["Здравствуйте, сколько стоит бокс?", "ru"],
    ["А доставка в Ош есть?", "ru"],
    ["Оа туура", "ky"],
    ["1 керек Ошко Аскар Шакирова 22", "ky"],
    ["👍", null],
  ])("%s → %s", (text, lang) => expect(detectLanguage(text)).toBe(lang));
});

describe("delivery", () => {
  it("classifies cities", () => {
    expect(classifyCity("Бишкек")).toBe("bishkek");
    expect(classifyCity("г. Бишкек, мкр Джал")).toBe("bishkek");
    expect(classifyCity("Ош")).toBe("osh");
    expect(classifyCity("Ош шаары")).toBe("osh");
    expect(classifyCity("Каракол")).toBe("region");
    expect(classifyCity("Кошой")).toBe("region"); // contains "ош" inside a word
  });
  it("quotes price ranges, not fixed fees", () => {
    const s = { ...DEFAULT_SETTINGS, city_fee_min: 150, city_fee_max: 500, region_fee_min: 350, region_fee_max: 400 };
    expect(deliveryQuote(s, "Бишкек")).toMatchObject({ method: "yandex", price_range_som: [150, 500] });
    expect(deliveryQuote(s, "Ош")).toMatchObject({ method: "yandex", price_range_som: [150, 500] });
    expect(deliveryQuote(s, "Талас")).toMatchObject({ method: "courier", price_range_som: [350, 400] });
  });
  it("charges packaging only in the warehouse where the shop pays for it", () => {
    const s = { ...DEFAULT_SETTINGS };
    expect(packagingPaid(s, "bishkek")).toBe(true);
    expect(packagingPaid(s, "osh")).toBe(false);
  });
  it("picks the warehouse by destination", () => {
    expect(warehouseFor("bishkek", "Бишкек", "nearest")).toBe("bishkek");
    expect(warehouseFor("osh", "Ош", "nearest")).toBe("osh");
    expect(warehouseFor("region", "Жалал-Абад", "nearest")).toBe("osh");
    expect(warehouseFor("region", "г. Кара-Суу", "nearest")).toBe("osh");
    expect(warehouseFor("region", "Баткен", "nearest")).toBe("osh");
    expect(warehouseFor("region", "Каракол", "nearest")).toBe("bishkek");
    expect(warehouseFor("region", "Нарын", "nearest")).toBe("bishkek");
    expect(warehouseFor("region", "Жалал-Абад", "bishkek")).toBe("bishkek");
    expect(warehouseFor("region", "Каракол", "osh")).toBe("osh");
    expect(warehouseFor("pickup", "", "nearest")).toBe("bishkek");
  });
  it("delivery quote names the shipping warehouse", () => {
    expect(deliveryQuote({ ...DEFAULT_SETTINGS }, "Узген")).toMatchObject({ method: "courier", ships_from_warehouse: "osh" });
    expect(deliveryQuote({ ...DEFAULT_SETTINGS }, "Токмок")).toMatchObject({ ships_from_warehouse: "bishkek" });
  });
});

describe("history handling", () => {
  it("drops thinking blocks and replaces images", () => {
    const m = sanitize({
      role: "assistant",
      content: [
        { type: "thinking", thinking: "", signature: "x" },
        { type: "text", text: "Привет" },
        { type: "tool_use", id: "t1", name: "get_catalog", input: {} },
      ],
    } as never);
    expect((m.content as { type: string }[]).map((b) => b.type)).toEqual(["text", "tool_use"]);
    const u = sanitize({ role: "user", content: [{ type: "image", source: { type: "url", url: "https://x" } }, { type: "text", text: "это?" }] } as never);
    expect((u.content as { type: string }[])[0]).toEqual({ type: "text", text: "[клиент прислал фото]" });
  });
  it("trims at a plain user message, never in the middle of a tool call", () => {
    const h = [];
    for (let i = 0; i < 30; i++) {
      h.push({ role: "user", content: [{ type: "text", text: `q${i}` }] });
      h.push({ role: "assistant", content: [{ type: "tool_use", id: `t${i}`, name: "get_catalog", input: {} }] });
      h.push({ role: "user", content: [{ type: "tool_result", tool_use_id: `t${i}`, content: "[]" }] });
    }
    const t = trimHistory(h as never);
    expect(t.length).toBeLessThanOrEqual(40);
    expect(t[0].role).toBe("user");
    expect(JSON.stringify(t[0])).not.toContain("tool_result");
  });
});

describe("splitMessage", () => {
  it("keeps short text whole and splits long text under the limit", () => {
    expect(splitMessage("hi", 10)).toEqual(["hi"]);
    const parts = splitMessage(("слово ".repeat(400)).trim(), 950);
    expect(parts.length).toBe(3);
    parts.forEach((p) => expect(p.length).toBeLessThanOrEqual(950));
  });
});

describe("webhook parsing", () => {
  it("parses Instagram messages and echoes", () => {
    const ev = parseInstagramWebhook({
      object: "instagram",
      entry: [{ id: "ME", messaging: [
        { sender: { id: "C1" }, recipient: { id: "ME" }, timestamp: 1, message: { mid: "m1", text: "Привет", attachments: [{ type: "image", payload: { url: "https://img" } }] } },
        { sender: { id: "ME" }, recipient: { id: "C1" }, timestamp: 2, message: { mid: "m2", text: "Ответ", is_echo: true } },
      ] }],
    });
    expect(ev[0]).toMatchObject({ kind: "message", customerId: "C1", mid: "m1", text: "Привет", images: ["https://img"] });
    expect(ev[1]).toMatchObject({ kind: "echo", customerId: "C1", mid: "m2" });
  });
  it("parses Instagram 'changes' deliveries and ignores Meta's sample payload", () => {
    const ev = parseInstagramWebhook({
      object: "instagram",
      entry: [{ id: "17841465379859296", changes: [
        { field: "messages", value: { sender: { id: "C9" }, recipient: { id: "17841465379859296" }, timestamp: "1", message: { mid: "m9", text: "Салам" } } },
        { field: "messages", value: { sender: { id: "12334" }, recipient: { id: "23245" }, timestamp: "1", message: { mid: "random_mid", text: "random_text" } } },
        { field: "comments", value: { text: "nice" } },
      ] }],
    });
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "message", customerId: "C9", text: "Салам" });
  });
  it("parses WhatsApp messages and Business-app echoes", () => {
    const ev = parseWhatsAppWebhook({
      entry: [{ changes: [
        { field: "messages", value: { contacts: [{ wa_id: "996555", profile: { name: "Айгуль" } }], messages: [{ from: "996555", id: "w1", type: "text", text: { body: "Салам" } }] } },
        { field: "smb_message_echoes", value: { message_echoes: [{ from: "996700", to: "996555", id: "w2", type: "text", text: { body: "Ок" } }] } },
      ] }],
    });
    expect(ev[0]).toMatchObject({ kind: "message", from: "996555", name: "Айгуль", text: "Салам" });
    expect(ev[1]).toMatchObject({ kind: "echo", from: "996555", id: "w2" });
  });
});

describe("Meta usage headers", () => {
  it("takes the highest percentage from app and business headers", async () => {
    const { parseUsagePct } = await import("@/lib/channels/meta");
    const h: Record<string, string> = {
      "x-app-usage": JSON.stringify({ call_count: 12, total_cputime: 3, total_time: 5 }),
      "x-business-use-case-usage": JSON.stringify({ "123": [{ type: "instagram", call_count: 64, total_cputime: 2, total_time: 4 }] }),
    };
    expect(parseUsagePct((n) => h[n] ?? null)).toBe(64);
    expect(parseUsagePct(() => null)).toBeNull();
    expect(parseUsagePct((n) => (n === "x-app-usage" ? "not json" : null))).toBeNull();
  });
});

describe("Instagram polling helpers", () => {
  it("describes forwarded posts and story replies", async () => {
    const { describeAttachments } = await import("@/lib/channels/instagram");
    expect(describeAttachments({ shares: { data: [{ link: "https://instagram.com/p/x", name: "Тёплый бокс 1699с" }] } }).note)
      .toBe("[клиент переслал публикацию: «Тёплый бокс 1699с»]");
    const r = describeAttachments({ attachments: { data: [{ image_data: { url: "https://cdn/x.jpg" } }] }, story: { id: 1 } });
    expect(r.images).toEqual(["https://cdn/x.jpg"]);
    expect(r.note).toBe("[ответ на вашу историю]");
  });
  it("strips markdown from replies", async () => {
    const { cleanReply } = await import("@/lib/bot/pipeline");
    expect(cleanReply("Есть **Теплый бокс** 🎁\n## Цена\n1699")).toBe("Есть Теплый бокс 🎁\nЦена\n1699");
  });
});

describe("Instagram webhook attachments", () => {
  it("describes shared posts and keeps their image", async () => {
    const { webhookAttachments } = await import("@/lib/channels/instagram");
    const r = webhookAttachments([{ type: "ig_post", payload: { url: "https://cdn/p.jpg", title: "Тёплый бокс" } }]);
    expect(r.images).toEqual(["https://cdn/p.jpg"]);
    expect(r.notes).toEqual(["[клиент переслал публикацию: «Тёплый бокс»]"]);
    expect(webhookAttachments([{ type: "audio", payload: { url: "x" } }]).notes).toEqual(["[голосовое сообщение]"]);
  });
});
