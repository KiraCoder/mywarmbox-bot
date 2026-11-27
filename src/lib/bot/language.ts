import type { Lang } from "../types";

// Letters that exist in Kyrgyz Cyrillic but not in Russian.
const KY_LETTERS = /[ңөүҢӨҮ]/;
// Frequent Kyrgyz words that customers type without the special letters.
const KY_WORDS = [
  "салам", "саламатсызбы", "канча", "барбы", "бар бы", "жокпу", "керек", "рахмат", "ракмат", "кандай",
  "жеткирүү", "жеткирип", "жеткиресизби", "сурасам", "болобу", "береси", "бересизби", "алсам", "алайын",
  "сиздер", "сиз", "эмне", "кайда", "качан", "мага", "менин", "буйрутма", "бүгүн", "бугун", "эртең", "эртен",
  "белек", "кыз", "апама", "досума", "жакшы", "ооба", "жок", "тыйын", "сом го", "дареги", "шаар",
  "туура", "оа", "болот", "болобу", "керекпи", "эмес", "мен", "сен", "алам", "аласызбы", "жиберем", "жибериңиз",
  "бүгүн", "саат", "дарек", "үй", "батир", "алуучу", "ошко", "бишкекке", "тапшырам", "макул", "мейли",
];

/** Best-effort language guess for one customer message. null = can't tell (emoji, numbers, Latin). */
export function detectLanguage(text: string): Lang | null {
  const t = text.toLowerCase();
  if (KY_LETTERS.test(t)) return "ky";
  const words = t.split(/[^a-zа-яёңөү]+/i).filter(Boolean);
  const kyHits = words.filter((w) => KY_WORDS.includes(w)).length;
  if (kyHits >= 1 && kyHits >= words.length * 0.2) return "ky";
  if (/[а-яё]/i.test(t)) return "ru";
  return null;
}
