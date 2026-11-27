import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { som, pct } from "@/lib/money";
import { CHANNEL, REGION, SOURCE } from "@/lib/labels";
import { formatDateTimeRu } from "@/lib/time";
import type { Order } from "@/lib/types";
import { PageHeader, Section, StatusChip } from "@/components/ui";
import { OrderActions } from "@/components/OrderActions";
import { WAREHOUSE_LABEL } from "@/lib/warehouse";
import { updateOrderMoney } from "../../actions";

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return v ? <div className="flex justify-between gap-4 py-2"><span className="text-text-2">{k}</span><span className="text-right">{v}</span></div> : null;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db().from("orders").select("*, order_items(*), conversations(username, external_id, channel)").eq("id", Number(id)).maybeSingle();
  if (!data) notFound();
  const o = data as Order & { conversations: { username: string | null; external_id: string; channel: string } | null };

  const sales = Number(o.items_total) - Number(o.discount);
  const profit = sales - Number(o.cost_total) - Number(o.delivery_cost);
  const contact =
    o.channel === "instagram" && o.conversations?.username ? `https://instagram.com/${o.conversations.username}` :
    o.channel === "whatsapp" && o.conversations ? `https://wa.me/${o.conversations.external_id}` :
    o.phone ? `tel:${o.phone}` : null;

  return (
    <>
      <PageHeader title={`Заказ #${o.id}`} back="/orders" action={<StatusChip status={o.status} />} />

      <div className="card divide-y divide-border !py-1 text-[15px]">
        <Row k="Клиент" v={o.customer_handle} />
        <Row k="Канал" v={`${CHANNEL[o.channel]} · ${o.created_by === "bot" ? "оформил бот" : "вручную"}`} />
        <Row k="Получатель" v={o.customer_name} />
        <Row k="Телефон" v={o.phone && <a className="text-accent" href={`tel:${o.phone}`}>{o.phone}</a>} />
        <Row k="Город" v={`${o.city ?? "—"} (${REGION[o.region_type ?? "unknown"]})`} />
        <Row k="Склад" v={WAREHOUSE_LABEL[o.warehouse] ?? o.warehouse} />
        <Row k="Адрес" v={o.address} />
        <Row k="Когда" v={o.delivery_date} />
        <Row k="Открытка" v={o.gift_note} />
        <Row k="Создан" v={formatDateTimeRu(o.created_at)} />
      </div>
      {contact && <a href={contact} target="_blank" className="btn-ghost mt-2 w-full">Написать клиенту</a>}
      {o.conversation_id && <Link href={`/chats/${o.conversation_id}`} className="mt-2 block text-center text-[14px] font-semibold text-accent">Открыть переписку с ботом</Link>}

      <Section title="Товары">
        <div className="card divide-y divide-border !py-1 text-[15px]">
          {(o.order_items ?? []).map((i) => (
            <div key={i.id} className="flex justify-between py-2"><span>{i.product_name} × {i.qty}</span><span className="tabnum">{som(i.unit_price * i.qty)}</span></div>
          ))}
          <Row k="Скидка" v={Number(o.discount) ? `−${som(Number(o.discount))}` : null} />
          <Row k="Доставка (клиент)" v={som(Number(o.delivery_fee))} />
          <div className="flex justify-between py-2 font-bold"><span>Итого к оплате</span><span className="tabnum">{som(Number(o.total))}</span></div>
        </div>
      </Section>

      <Section title="Юнит-экономика заказа">
        <div className="card divide-y divide-border !py-1 text-[15px]">
          <Row k="Выручка (товары − скидка)" v={som(sales)} />
          <Row k="Себестоимость" v={`−${som(Number(o.cost_total))}`} />
          <Row k="Доставка за наш счёт" v={Number(o.delivery_cost) ? `−${som(Number(o.delivery_cost))}` : "0 с"} />
          <div className={`flex justify-between py-2 font-bold ${profit < 0 ? "text-bad" : "text-good"}`}><span>Прибыль с заказа</span><span className="tabnum">{som(profit)} · {pct(sales ? profit / sales : 0)}</span></div>
        </div>
      </Section>

      <Section title="Изменить суммы">
        <form action={updateOrderMoney.bind(null, o.id)} className="card grid grid-cols-2 gap-3">
          <label><span className="label">Скидка</span><input name="discount" inputMode="decimal" defaultValue={Number(o.discount)} className="field" /></label>
          <label><span className="label">Доставка (клиент)</span><input name="delivery_fee" inputMode="decimal" defaultValue={Number(o.delivery_fee)} className="field" /></label>
          <label><span className="label">Доставка (мы платим)</span><input name="delivery_cost" inputMode="decimal" defaultValue={Number(o.delivery_cost)} className="field" /></label>
          <label><span className="label">Источник</span>
            <select name="source" defaultValue={o.source} className="field">{Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="col-span-2"><span className="label">Заметка</span><textarea name="note" defaultValue={o.note ?? ""} rows={2} className="field" /></label>
          <button className="btn-ghost col-span-2">Сохранить</button>
        </form>
      </Section>

      <Section title="Статус">
        <OrderActions id={o.id} status={o.status} />
      </Section>
    </>
  );
}
