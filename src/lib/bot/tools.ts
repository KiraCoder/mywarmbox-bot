import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "../db";
import { env } from "../env";
import { listProducts } from "../data";
import { som } from "../money";
import { notifyOwner } from "../notify";
import { packagingPaid, type Settings } from "../settings";
import { alertLowStockAfterOrder } from "../stock";
import { warehouseFor, WAREHOUSE_LABEL, type Warehouse } from "../warehouse";
import type { Conversation, Order } from "../types";

export type Tool = Anthropic.Beta.BetaTool;

export const TOOLS: Tool[] = [
  {
    name: "get_catalog",
    description:
      "Get the current list of gift boxes from the shop's CRM: id, name and what's inside (always write box and item names exactly as given, in Russian, even in Kyrgyz chats), stock in each warehouse (Bishkek, Osh), price in som, stock status and whether a photo exists. Call this before stating any price, contents or availability.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_delivery_quote",
    description:
      "Get delivery method, typical price range and timing for a city or village in Kyrgyzstan. Bishkek and Osh use Yandex Delivery (price by distance); other places use an express courier (1–2 days). Prices are ranges, never exact.",
    input_schema: {
      type: "object",
      properties: {
        city: { type: "string", description: "City or village name as the customer wrote it, e.g. 'Бишкек', 'Ош', 'Каракол', 'Токмок'." },
      },
      required: ["city"],
      additionalProperties: false,
    },
  },
  {
    name: "send_product_photo",
    description: "Send the photo of a box to the customer in this chat. Use when they ask to see it or are choosing.",
    input_schema: {
      type: "object",
      properties: { product_id: { type: "string", description: "Product id from get_catalog." } },
      required: ["product_id"],
      additionalProperties: false,
    },
  },
  {
    name: "create_order",
    description:
      "Create a confirmed order in the CRM. This takes the boxes out of stock and notifies the owner. Only call it after the customer explicitly confirmed your order summary.",
    input_schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              product_id: { type: "string" },
              qty: { type: "integer", minimum: 1 },
            },
            required: ["product_id", "qty"],
            additionalProperties: false,
          },
          minItems: 1,
        },
        customer_name: { type: "string", description: "Recipient name (and sender name if different)." },
        phone: { type: "string", description: "Recipient phone number." },
        city: { type: "string" },
        address: { type: "string", description: "Full address with street, house, apartment, landmark." },
        delivery_date: { type: "string", description: "Desired delivery date/time as agreed, e.g. '28.11 до 18:00'." },
        gift_note: { type: "string", description: "Greeting card text / wishes, if any." },
        source: {
          type: "string",
          enum: ["ad", "organic", "repeat", "unknown"],
          description: "How the customer found the shop, if they mentioned it (saw an ad, follows the page, ordered before).",
        },
        note: { type: "string", description: "Anything else the owner should know." },
        warehouse: {
          type: "string",
          enum: ["bishkek", "osh"],
          description: "Only if the customer agreed to ship from the OTHER city because the usual warehouse is out of stock. Omit otherwise (the shop picks the warehouse by the city).",
        },
      },
      required: ["items", "customer_name", "phone", "city", "address"],
      additionalProperties: false,
    },
  },
  {
    name: "handoff_to_owner",
    description:
      "Hand this chat to the owner (a human). Sends the owner a WhatsApp alert and pauses the bot in this chat. Use for complaints, custom requests, explicit requests for a manager, uncertain cases, or orders in consult mode.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", enum: ["order_to_confirm", "complaint", "custom_request", "wants_human", "other"] },
        summary: { type: "string", description: "Short summary for the owner in Russian, including any order details collected." },
      },
      required: ["reason", "summary"],
      additionalProperties: false,
    },
  },
];

export interface ToolContext {
  conversation: Conversation;
  settings: Settings;
  sendImage: (url: string) => Promise<void>;
  events: { orders: Order[]; handedOff: boolean };
}

// ── City classification ──────────────────────────────────────────
const BISHKEK = ["бишкек", "bishkek", "бишкеке", "фрунзе"];
const OSH = ["ош", "osh", "оше", "ош шаары"];

export function classifyCity(city: string): "bishkek" | "osh" | "region" {
  const c = city.toLowerCase().replace(/[^a-zа-яёңөү ]/gi, " ").trim();
  const words = c.split(/\s+/);
  if (BISHKEK.some((b) => c.includes(b))) return "bishkek";
  if (words.some((w) => OSH.includes(w)) || c === "ош") return "osh";
  return "region";
}

export function deliveryQuote(s: Settings, city: string) {
  const region = classifyCity(city);
  const inCity = region !== "region";
  return {
    region,
    ships_from_warehouse: warehouseFor(region, city, s.region_warehouse),
    method: inCity ? "yandex" : "courier",
    method_name: inCity ? "Яндекс Доставка" : s.region_courier_name,
    price_range_som: inCity ? [s.city_fee_min, s.city_fee_max] : [s.region_fee_min, s.region_fee_max],
    price_note: inCity
      ? "Yandex calculates the price in real time by distance; the exact amount is known when the courier is ordered."
      : "The price depends on the exact destination; the manager confirms it.",
    timing: inCity
      ? `в тот же день при заказе до ${s.same_day_cutoff}, иначе на следующий день`
      : s.region_delivery_days,
  } as const;
}

// ── Tool execution ───────────────────────────────────────────────
export async function runTool(name: string, input: any, ctx: ToolContext): Promise<string> {
  switch (name) {
    case "get_catalog": {
      const products = await listProducts({ activeOnly: true });
      if (!products.length) return "Catalog is empty. Tell the customer a manager will send the current assortment and call handoff_to_owner.";
      return JSON.stringify(
        products.map((p) => ({
          id: p.id,
          name: p.name,
          contents: p.description || undefined,
          price_som: p.price,
          in_stock_bishkek: p.stock_by.bishkek > 0,
          in_stock_osh: p.stock_by.osh > 0,
          few_left_bishkek: p.stock_by.bishkek > 0 && p.stock_by.bishkek <= 3 ? p.stock_by.bishkek : undefined,
          few_left_osh: p.stock_by.osh > 0 && p.stock_by.osh <= 3 ? p.stock_by.osh : undefined,
          has_photo: Boolean(p.photo_url),
        })),
      );
    }

    case "get_delivery_quote":
      return JSON.stringify(deliveryQuote(ctx.settings, String(input.city ?? "")));

    case "send_product_photo": {
      const { data } = await db().from("products").select("photo_url,name").eq("id", input.product_id).maybeSingle();
      if (!data?.photo_url) return "This box has no photo in the CRM. Describe it instead.";
      await ctx.sendImage(data.photo_url);
      return `Photo of "${data.name}" sent.`;
    }

    case "create_order":
      return createOrderTool(input, ctx);

    case "handoff_to_owner": {
      const until = new Date(Date.now() + ctx.settings.owner_takeover_hours * 3600_000).toISOString();
      await db().from("conversations").update({ needs_human: true, bot_paused_until: until }).eq("id", ctx.conversation.id);
      ctx.events.handedOff = true;
      if (ctx.settings.notify_handoffs) {
        const label = { order_to_confirm: "🛒 Заказ на подтверждение", complaint: "⚠️ Жалоба", custom_request: "✨ Индивидуальный запрос", wants_human: "🙋 Клиент просит менеджера", other: "💬 Нужен менеджер" }[input.reason as string] ?? "💬 Нужен менеджер";
        await notifyOwner(`${label}\n${who(ctx.conversation)}\n\n${input.summary}\n\nБот на паузе в этом чате ${ctx.settings.owner_takeover_hours} ч.${link(ctx.conversation)}`, { url: `/chats/${ctx.conversation.id}`, tag: `chat-${ctx.conversation.id}` });
      }
      return "Handed off. The bot is paused in this chat. Tell the customer a manager will reply soon.";
    }

    default:
      return `Unknown tool ${name}`;
  }
}

async function createOrderTool(input: any, ctx: ToolContext): Promise<string> {
  const s = ctx.settings;
  if (s.bot_mode === "consult") {
    return "Orders are handled by a manager right now (consult mode). Do not create the order: call handoff_to_owner with reason order_to_confirm and the full summary.";
  }
  const products = await listProducts();
  const q = deliveryQuote(s, String(input.city));
  const warehouse: Warehouse = input.warehouse === "osh" || input.warehouse === "bishkek" ? input.warehouse : q.ships_from_warehouse;
  const c = ctx.conversation;

  const { data, error } = await db().rpc("create_order", {
    p: {
      channel: c.channel,
      conversation_id: c.id,
      customer_handle: c.channel === "instagram" ? (c.username ? `@${c.username}` : c.external_id) : `+${c.external_id}`,
      customer_name: input.customer_name,
      phone: input.phone,
      city: input.city,
      region_type: q.region,
      address: input.address,
      delivery_method: q.method,
      delivery_date: input.delivery_date ?? null,
      gift_note: input.gift_note ?? null,
      // Delivery price isn't known yet (Yandex calculates it); the owner can enter it on the order later.
      delivery_fee: 0,
      delivery_cost: 0,
      warehouse,
      charge_packaging: packagingPaid(s, warehouse),
      discount: 0,
      source: c.order_count > 0 ? "repeat" : input.source ?? "unknown",
      created_by: "bot",
      note: input.note ?? null,
      items: input.items,
    },
  });

  if (error) {
    const m = error.message;
    if (m.includes("OUT_OF_STOCK")) {
      const [, name, left, wh] = m.match(/OUT_OF_STOCK:(.*?):(\d+):(\w+)/) ?? [];
      const other = wh === "osh" ? "bishkek" : "osh";
      return `Not created: the ${wh} warehouse has only ${left} of "${name}". Check get_catalog: if the ${other} warehouse has it, offer to send it from there (it takes longer) and, if the customer agrees, call create_order again with warehouse="${other}". Otherwise offer another quantity or another box.`;
    }
    if (m.includes("PRODUCT_NOT_FOUND")) return "Not created: unknown product id. Call get_catalog and use the exact ids.";
    console.error("[create_order]", error);
    return "Not created because of a technical error. Tell the customer a manager will confirm the order and call handoff_to_owner with the order summary.";
  }

  const order = data as Order;
  ctx.events.orders.push(order);
  if (s.notify_new_orders) await notifyOwner(orderAlert(order, input, c, products), { url: `/orders/${order.id}`, tag: `order-${order.id}` });
  await alertLowStockAfterOrder(order.id, warehouse, s);
  return JSON.stringify({
    created: true,
    order_number: order.id,
    boxes_total_som: Number(order.items_total),
    delivery: `not included: ${q.method_name}, usually ${q.price_range_som[0]}–${q.price_range_som[1]} som, confirmed by the manager`,
    next_step: "Tell the customer the order number and the sum for the boxes, and that a manager will message shortly with payment details, the exact delivery price and the delivery time.",
  });
}

function who(c: Conversation): string {
  if (c.channel === "instagram") return `Instagram: ${c.username ? `@${c.username}` : c.display_name ?? c.external_id}`;
  return `WhatsApp: +${c.external_id}${c.display_name ? ` (${c.display_name})` : ""}`;
}

function link(c: Conversation): string {
  if (c.channel === "instagram" && c.username) return `\nПрофиль: https://instagram.com/${c.username}`;
  if (c.channel === "whatsapp") return `\nЧат: https://wa.me/${c.external_id}`;
  return "";
}

function orderAlert(o: Order, input: any, c: Conversation, products: { id: string; name: string; price: number }[]): string {
  const byId = new Map(products.map((p) => [p.id, p]));
  const items = (input.items as { product_id: string; qty: number }[])
    .map((i) => `• ${byId.get(i.product_id)?.name ?? "?"} × ${i.qty}`)
    .join("\n");
  return [
    `🎁 Новый заказ #${o.id}`,
    who(c),
    "",
    items,
    `Склад: ${WAREHOUSE_LABEL[o.warehouse as Warehouse] ?? o.warehouse}`,
    `Сумма за боксы: ${som(Number(o.items_total))} (доставка отдельно — уточните у ${o.region_type === "region" ? "курьера" : "Яндекса"})`,
    `Получатель: ${input.customer_name}, ${input.phone}`,
    `Адрес: ${input.city}, ${input.address}`,
    input.delivery_date ? `Когда: ${input.delivery_date}` : "",
    input.gift_note ? `Открытка: ${input.gift_note}` : "",
    input.note ? `Заметка: ${input.note}` : "",
    "",
    `Боксы зарезервированы. Отправьте клиенту реквизиты, затем в CRM нажмите «✅ Отправлен» или «❌ Отменён».${link(c)}`,
    env.appUrl ? `CRM: ${env.appUrl}/orders/${o.id}` : "",
  ].filter((l) => l !== "").join("\n").replace(/\n(?=Склад)/, "\n\n");
}
