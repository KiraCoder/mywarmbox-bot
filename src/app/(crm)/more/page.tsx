import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { logout } from "../actions";

const ITEMS = [
  { href: "/analytics", title: "Аналитика", sub: "Продажи, прибыль, реклама, каналы за любой период" },
  { href: "/expenses", title: "Расходы", sub: "Реклама в Instagram, упаковка, доставка и др." },
  { href: "/settings", title: "Настройки бота", sub: "Доставка, оплата, акции, режим, уведомления" },
  { href: "/settings/instagram", title: "Подключение Instagram", sub: "Проверка связи с Meta и подписка на сообщения" },
];

export default function MorePage() {
  return (
    <>
      <PageHeader title="Ещё" />
      <ul className="space-y-2">
        {ITEMS.map((i) => (
          <li key={i.href}>
            <Link href={i.href} className="card flex items-center gap-3">
              <span className="flex-1"><span className="block font-semibold">{i.title}</span><span className="block text-[13px] text-text-2">{i.sub}</span></span>
              <span className="text-text-2">›</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="card mt-6 text-[14px] text-text-2">
        <p className="mb-1 font-semibold text-text">Как установить как приложение</p>
        iPhone: откройте сайт в Safari → кнопка «Поделиться» → «На экран „Домой“». Android: меню Chrome → «Установить приложение».
      </div>
      <form action={logout} className="mt-6"><button className="btn-ghost w-full">Выйти</button></form>
    </>
  );
}
