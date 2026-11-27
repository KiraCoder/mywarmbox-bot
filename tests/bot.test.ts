import { describe, expect, it } from "vitest";
import { detectLanguage } from "@/lib/bot/language";
import { classifyCity, deliveryQuote } from "@/lib/bot/tools";
import { sanitize, trimHistory } from "@/lib/bot/agent";
import { DEFAULT_SETTINGS } from "@/lib/settings";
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
  it("quotes fees and free delivery", () => {
    const s = { ...DEFAULT_SETTINGS, bishkek_fee: 250, region_fee: 350, free_delivery_from: 5000 };
    expect(deliveryQuote(s, "Бишкек", 2000)).toMatchObject({ method: "yandex", customer_pays: 250, shop_pays: 0 });
    expect(deliveryQuote(s, "Бишкек", 6000)).toMatchObject({ customer_pays: 0, shop_pays: 250, free_delivery_applied: true });
    expect(deliveryQuote(s, "Талас")).toMatchObject({ method: "courier", customer_pays: 350 });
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
