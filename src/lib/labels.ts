export const CHANNEL: Record<string, string> = { instagram: "Instagram", whatsapp: "WhatsApp", threads: "Threads", manual: "Вручную" };
export const STATUS: Record<string, string> = { new: "Новый · резерв", confirmed: "Оплачен · резерв", shipped: "Отправлен", delivered: "Доставлен", cancelled: "Отменён" };
export const STATUS_TONE: Record<string, string> = {
  new: "bg-accent-soft text-accent", confirmed: "bg-warn-soft text-warn", shipped: "bg-warn-soft text-warn",
  delivered: "bg-good-soft text-good", cancelled: "bg-surface-2 text-text-2",
};
export const REGION: Record<string, string> = { bishkek: "Бишкек", osh: "Ош", region: "Регионы", pickup: "Самовывоз", unknown: "Не указано" };
export const SOURCE: Record<string, string> = { ad: "Реклама", organic: "Органика", repeat: "Повторный", unknown: "Не известно" };
export const EXPENSE: Record<string, string> = {
  ads: "Реклама", purchase: "Закупка товара", packaging: "Упаковка", delivery: "Доставка", salary: "Зарплата", rent: "Аренда", other: "Другое",
};
export const MODE: Record<string, { label: string; hint: string }> = {
  auto: { label: "Авто", hint: "Бот отвечает и сам оформляет заказы" },
  consult: { label: "Консультант", hint: "Бот отвечает, заказы подтверждаете вы" },
  away: { label: "Отпуск", hint: "Бот принимает заказы и предупреждает о дате доставки" },
  off: { label: "Выключен", hint: "Бот молчит, вам приходят уведомления" },
};
