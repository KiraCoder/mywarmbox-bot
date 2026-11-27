import { BOT_MODELS, getSettings, type Settings } from "@/lib/settings";
import { MODE } from "@/lib/labels";
import { PageHeader, Section } from "@/components/ui";
import { SaveButton } from "@/components/SaveButton";
import { PushToggle } from "@/components/PushToggle";
import { saveSettingsForm } from "../actions";

type S = Settings;
type K = keyof S;

function T({ s, name, label, rows = 2, hint }: { s: S; name: K; label: string; rows?: number; hint?: string }) {
  return (
    <label className="block"><span className="label">{label}</span>
      <textarea name={name} rows={rows} defaultValue={String(s[name] ?? "")} className="field" />
      {hint && <span className="mt-1 block text-[12px] text-text-2">{hint}</span>}
    </label>
  );
}
function I({ s, name, label, type = "text", hint }: { s: S; name: K; label: string; type?: string; hint?: string }) {
  return (
    <label className="block"><span className="label">{label}</span>
      <input name={name} type={type} inputMode={type === "number" ? "decimal" : undefined} defaultValue={String(s[name] ?? "")} className="field" />
      {hint && <span className="mt-1 block text-[12px] text-text-2">{hint}</span>}
    </label>
  );
}
function C({ s, name, label }: { s: S; name: K; label: string }) {
  return <label className="flex items-center gap-3 py-1"><input type="checkbox" name={name} defaultChecked={Boolean(s[name])} className="h-5 w-5 accent-[var(--accent)]" />{label}</label>;
}

export default async function SettingsPage() {
  const s = await getSettings();
  return (
    <>
      <PageHeader title="Настройки бота" back="/more" />
      <div className="card mb-2">
        <p className="mb-2 font-semibold">Уведомления на телефон</p>
        <p className="mb-3 text-[13px] text-text-2">Новые заказы, «нужен менеджер», остатки по складам и итоги дня/недели приходят уведомлением от этого приложения. Нажмите на уведомление — откроется нужный экран.</p>
        <PushToggle publicKey={process.env.VAPID_PUBLIC_KEY ?? ""} />
      </div>
      <form action={saveSettingsForm} className="pb-4">
        <Section title="Режим">
          <div className="card space-y-3">
            <label className="block"><span className="label">Режим работы</span>
              <select name="bot_mode" defaultValue={s.bot_mode} className="field">
                {Object.entries(MODE).map(([k, m]) => <option key={k} value={k}>{m.label} — {m.hint}</option>)}
              </select>
            </label>
            <I s={s} name="away_until_text" label="Режим «Отпуск»: доставка начнётся с" hint="Например: «3 января». Бот предупредит клиентов до оформления." />
            <T s={s} name="custom_instructions" rows={4} label="Указания боту (акции, новости, особые правила)"
              hint="Пишите обычным языком. Например: «До 31.12 при заказе 2 боксов — открытка в подарок. На 8 марта предзаказ до 5 марта.»" />
          </div>
        </Section>

        <Section title="Модель ИИ (качество и цена)">
          <div className="card space-y-3">
            <p className="text-[13px] text-text-2">Бот выбирает модель по языку переписки. Если ответы на каком-то языке хуже, чем хотелось бы, выберите модель умнее. Расход видно в «Аналитика → ИИ-бот».</p>
            <label className="block"><span className="label">Русские чаты</span>
              <select name="model_ru" defaultValue={s.model_ru} className="field">
                {BOT_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <label className="block"><span className="label">Кыргызские чаты</span>
              <select name="model_ky" defaultValue={s.model_ky} className="field">
                {BOT_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          </div>
        </Section>

        <Section title="О магазине">
          <div className="card space-y-3">
            <I s={s} name="business_name" label="Название" />
            <T s={s} name="business_about" rows={3} label="Коротко о магазине (бот рассказывает клиентам)" />
            <I s={s} name="working_hours" label="Часы работы" />
            <T s={s} name="payment_methods" label="Способы оплаты" />
            <I s={s} name="pickup_address" label="Адрес самовывоза (пусто — только доставка)" />
          </div>
        </Section>

        <Section title="Доставка">
          <div className="card grid grid-cols-2 gap-3">
            <p className="col-span-2 text-[13px] text-text-2">Яндекс считает цену по расстоянию, поэтому бот называет клиенту диапазон, а точную сумму вы уточняете при отправке.</p>
            <I s={s} name="city_fee_min" type="number" label="Бишкек/Ош (Яндекс) от, сом" />
            <I s={s} name="city_fee_max" type="number" label="Бишкек/Ош (Яндекс) до, сом" />
            <I s={s} name="region_fee_min" type="number" label="Регионы от, сом" />
            <I s={s} name="region_fee_max" type="number" label="Регионы до, сом" />
            <I s={s} name="same_day_cutoff" label="В тот же день, если заказ до" />
            <I s={s} name="region_delivery_days" label="Срок по регионам" />
            <div className="col-span-2"><I s={s} name="region_courier_name" label="Служба доставки по регионам" /></div>
            <div className="col-span-2"><T s={s} name="delivery_notes" label="Доп. информация о доставке" /></div>
          </div>
        </Section>

        <Section title="Склады и упаковка">
          <div className="card space-y-3">
            <p className="text-[13px] text-text-2">У каждого бокса отдельный остаток в Бишкеке и в Оше. Заказ по Бишкеку списывается со склада Бишкек, по Ошу — со склада Ош.</p>
            <label className="block"><span className="label">Заказы в регионы отправляем со склада</span>
              <select name="region_warehouse" defaultValue={s.region_warehouse} className="field">
                <option value="nearest">Ближайший: юг (Жалал-Абад, Баткен, Ошская обл.) — Ош, остальные — Бишкек</option>
                <option value="bishkek">Всегда Бишкек</option>
                <option value="osh">Всегда Ош</option>
              </select>
            </label>
            <div>
              <span className="label">Где мы платим за упаковку? (если нет — упаковываем сами, упаковка не входит в себестоимость)</span>
              <C s={s} name="packaging_paid_bishkek" label="Склад Бишкек" />
              <C s={s} name="packaging_paid_osh" label="Склад Ош" />
            </div>
          </div>
        </Section>

        <Section title="Какие уведомления присылать">
          <div className="card space-y-3">
            <div>
              <C s={s} name="notify_new_orders" label="Новый заказ" />
              <C s={s} name="notify_handoffs" label="Клиенту нужен менеджер" />
              <C s={s} name="notify_low_stock" label="Бокс заканчивается на складе (Бишкек / Ош отдельно)" />
              <C s={s} name="daily_report" label="Итоги дня (21:00)" />
              <C s={s} name="weekly_report" label="Итоги недели (воскресенье, 21:10)" />
            </div>
            <I s={s} name="owner_takeover_hours" type="number" label="Бот молчит в чате после вашего ответа, часов" />
            <details>
              <summary className="cursor-pointer text-[14px] text-text-2">WhatsApp (если подключите позже)</summary>
              <div className="mt-3 space-y-3">
                <I s={s} name="owner_whatsapp" label="Ваш личный WhatsApp для уведомлений" hint="С кодом страны, например 996555123456. Работает только после подключения WhatsApp Business API." />
                <I s={s} name="wa_template_alert" label="Шаблон WhatsApp для уведомлений (необязательно)" />
              </div>
            </details>
          </div>
        </Section>

        <div className="sticky bottom-24 mt-6"><SaveButton /></div>
      </form>
    </>
  );
}
