export type Channel = "instagram" | "whatsapp" | "threads";
export type OrderChannel = Channel | "manual";
export type OrderStatus = "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
export type Lang = "ru" | "ky";

export interface Product {
  id: string;
  name: string;
  name_ky: string | null;
  description: string | null;
  description_ky: string | null;
  price: number;
  cost_price: number;
  packaging_cost: number;
  stock: number;                                  // total across warehouses (computed)
  stock_by: { bishkek: number; osh: number };     // per warehouse
  low_stock_threshold: number;                    // "мало" alert, applied to each warehouse
  photo_url: string | null;
  active: boolean;
  sort: number;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: string | null;
  product_name: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
}

export interface Order {
  id: number;
  channel: OrderChannel;
  conversation_id: string | null;
  customer_handle: string | null;
  customer_name: string | null;
  phone: string | null;
  city: string | null;
  region_type: "bishkek" | "osh" | "region" | "pickup" | null;
  address: string | null;
  delivery_method: "yandex" | "courier" | "pickup" | null;
  delivery_date: string | null;
  gift_note: string | null;
  delivery_fee: number;
  delivery_cost: number;
  discount: number;
  items_total: number;
  total: number;
  cost_total: number;
  status: OrderStatus;
  source: "ad" | "organic" | "repeat" | "unknown";
  created_by: "bot" | "owner";
  warehouse: "bishkek" | "osh";
  note: string | null;
  created_at: string;
  cancelled_at: string | null;
  order_items?: OrderItem[];
}

export interface Expense {
  id: number;
  spent_on: string;
  category: "ads" | "purchase" | "packaging" | "delivery" | "salary" | "rent" | "other";
  platform: "instagram" | "threads" | "whatsapp" | "other" | null;
  campaign: string | null;
  amount: number;
  ad_reach: number | null;
  ad_clicks: number | null;
  ad_messages: number | null;
  note: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  channel: Channel;
  external_id: string;
  username: string | null;
  display_name: string | null;
  language: Lang;
  history: unknown[];
  bot_paused_until: string | null;
  needs_human: boolean;
  last_customer_message_at: string | null;
  last_message_preview: string | null;
  customer_message_count: number;
  order_count: number;
  created_at: string;
}
