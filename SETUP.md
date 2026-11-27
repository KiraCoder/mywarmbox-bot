# MyWarmBox — setup guide

What this system does:

- **The bot** answers customers in **Instagram Direct** and **WhatsApp** in Russian or Kyrgyz
  (whichever the customer writes in). It knows the boxes, prices, live stock and delivery rules,
  sends product photos, and takes orders.
- When an order is placed, **stock goes down by itself** and the owner gets a **WhatsApp alert**
  ("New order #1012 from Instagram @aigul…"), then continues the chat by hand in Instagram/WhatsApp.
- **The CRM** (a website that installs on the phone like an app) has orders, products with
  **unit economics**, expenses, **analytics for any period**, all bot chats, and bot settings and modes.
- At **21:00 every day** (and Sunday for the week) a **summary** goes to WhatsApp: sales, revenue,
  expenses, net profit, conversion, and boxes that are running out.

> **Threads:** Meta's Threads API has **no direct messages**, so no bot can answer Threads DMs.
> Put the WhatsApp link (`https://wa.me/996XXXXXXXXX`) and "write us in Instagram Direct" in the
> Threads bio and posts: those chats then go to the bot.

---

## 0. Accounts you need (all should belong to the business owner)

| What | Why | Cost |
|---|---|---|
| Supabase account | database | free tier |
| Vercel account | hosts the CRM + bot | free (Hobby) |
| Anthropic Console account | the bot's AI (Claude) | pay per use, set a monthly limit |
| Meta developer account + Meta Business portfolio | Instagram + WhatsApp APIs | free; WhatsApp alerts outside the 24h window cost a few cents |
| Instagram **Professional** account (Business or Creator) | required for the Messaging API | free |

---

## 1. Database (Supabase)

1. Create a project at https://supabase.com (any region close to Kyrgyzstan, e.g. **Singapore** or **Frankfurt**).
2. **SQL Editor** → paste the whole file `supabase/migrations/0001_init.sql` → **Run** (this also creates the public `products` photo bucket).
3. **Project Settings → API**: copy the **Project URL** and the **service_role** key (keep it secret).

## 2. Claude API key

1. https://console.anthropic.com → **API keys** → create a key.
2. **Billing → Limits**: set a monthly spend limit (for example $30).

## 3. Deploy the website (Vercel)

1. https://vercel.com → **Add New → Project** → import this GitHub repository.
2. The function region is set in `vercel.json` (`sin1`, Singapore). If the database is in another region, change it to the nearest Vercel region (e.g. `fra1` for Frankfurt).
3. **Settings → Environment Variables**: add everything from `.env.example`:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_PASSWORD`: the CRM login password
   - `SESSION_SECRET`, `CRON_SECRET`: two different long random strings
   - `APP_URL`: the site address, e.g. `https://mywarmbox.vercel.app`
   - `ANTHROPIC_API_KEY`
   - `META_VERIFY_TOKEN`: make up any word, e.g. `warmbox-2026`
   - The Instagram and WhatsApp values come from step 4; add them then and **redeploy**.
4. Deploy. Open the site, log in, and fill in **Ещё → Настройки бота** (delivery price ranges,
   where you pay for packaging, payment methods, the owner's personal WhatsApp number) and add
   the boxes in **Товары**.

The daily/weekly summaries and the Instagram token refresh run automatically (`vercel.json`).

## 4. Connect Meta

Create **one Meta app** at https://developers.facebook.com → **My Apps → Create app** →
use case **"Other" → type "Business"**, and link it to the shop's Meta Business portfolio.
In **App settings → Basic**, set **Privacy policy URL** = `https://<your-site>/privacy`.

### 4a. Instagram Direct

1. On the phone: Instagram → Settings → **Account type → Professional** (if it isn't already).
   Then **Settings → Messages and story replies → Message controls → Connected tools →
   Allow access to messages: ON**.
2. In the Meta app: **Add product → Instagram → "API setup with Instagram login"**.
3. **Generate access tokens** → **Add account** → log in with the **shop's** Instagram →
   copy the token → Vercel `IG_ACCESS_TOKEN`.
4. Copy the **Instagram app secret** → Vercel `IG_APP_SECRET`.
5. **Configure webhooks**: Callback URL `https://<your-site>/api/webhooks/instagram`,
   Verify token = your `META_VERIFY_TOKEN` → **Verify and save** → subscribe to **messages**.
6. Switch the app to **Live** (top of the dashboard).

Because the shop's own Instagram account is connected to its own app, **Standard Access** is
enough and App Review is normally **not** required. If Meta asks for review of
`instagram_business_manage_messages`, submit it with a short screen recording of the bot answering
a DM. Allow anywhere from a few days to a couple of weeks for that.

### 4b. WhatsApp

**Choose the number:**

- **Option A (recommended): keep the current WhatsApp Business number** with **Coexistence**.
  The WhatsApp Business app keeps working on the phone, and the bot answers through the API on
  the same number. During WhatsApp setup choose **"Connect your existing WhatsApp Business app"**
  and scan the QR code from the phone (the app must be version 2.24.17 or newer). The phone has to
  open the app at least once every ~14 days, or Meta disconnects the number.
- **Option B: a new SIM only for the bot.** The number must not be registered in any WhatsApp app.

In both cases the **owner's personal number** (where alerts go) must be **different** from the
shop number.

Steps:
1. In the Meta app: **Add product → WhatsApp** → follow **Quickstart** with the shop number.
2. **WhatsApp → API Setup**: copy the **Phone number ID** → Vercel `WA_PHONE_NUMBER_ID`.
3. Permanent token: **Business settings → Users → System users → Add** (Admin) →
   **Assign assets** (the app + the WhatsApp account, full control) → **Generate token** with
   `whatsapp_business_messaging` and `whatsapp_business_management` → Vercel `WA_ACCESS_TOKEN`.
4. **App settings → Basic → App secret** → Vercel `WA_APP_SECRET`.
5. **WhatsApp → Configuration → Webhook**: Callback URL `https://<your-site>/api/webhooks/whatsapp`,
   Verify token = `META_VERIFY_TOKEN`. Subscribe to **messages** and, for Option A,
   **smb_message_echoes** (this lets the bot notice when the owner replies from the phone).
6. Add a payment method in WhatsApp Manager (only paid templates use it; customer chats are free).

**Alerts and the 24-hour rule:** WhatsApp lets the shop number send free-form messages to the
owner only within 24 h of the owner's last message *to the shop number*. Easiest habit: each
morning the owner sends **"отчет"** to the shop number. That reopens the window and returns
yesterday's numbers. As a backup, create a **Utility** message template (WhatsApp Manager →
Message templates) whose body is `Уведомление MyWarmBox: {{1}}`, wait for approval, and put its
name into **Настройки → Шаблон WhatsApp**.

### Owner commands (send them from the owner's own WhatsApp to the shop number)

| Command | What it does |
|---|---|
| `отчет` | today's summary |
| `неделя` | the last 7 days |
| `склад` | stock of every box |
| `заказы` | today's orders |
| `бот выкл` / `бот вкл` | turn the bot off / on |
| `консультант` | bot answers, the owner confirms orders |
| `отпуск` | bot takes orders but warns about the delivery start date |

## 5. Install the CRM on the phone

**iPhone:** open the site in **Safari** → **Share** → **Add to Home Screen**.
**Android:** Chrome menu → **Install app**. It opens full-screen like an app and stays logged in.

## 6. Test before going live

1. Add 2–3 boxes with prices, cost and stock.
2. From another Instagram account, write to the shop: "Салам, кандай бокстор бар?" → the bot
   should reply in Kyrgyz. Then "Сколько стоит доставка в Каракол?" → it should reply in Russian.
3. Place a test order → check the WhatsApp alert, that stock went down by 1, and that the order
   is in **Заказы**. Cancel it in the CRM → stock goes back up.
4. Reply by hand in the Instagram app → the bot should go quiet in that chat (**Чаты** shows "пауза").

## How the bot behaves

- **Modes** (Сводка screen, one tap): **Авто** (answers + takes orders), **Консультант** (answers,
  owner confirms orders), **Отпуск** (takes orders, warns about the delivery date), **Выключен**.
- **Указания боту** in Settings: write promos or temporary rules in plain words and the bot
  follows them immediately ("до 31.12 открытка в подарок").
- The bot never takes payment. After an order it tells the customer that a manager will send
  payment details.
- It hands the chat to the owner (WhatsApp alert, bot pauses in that chat) for complaints,
  custom or wholesale requests, or when the customer asks for a human.
- When the owner replies by hand in a chat, the bot stays quiet there for 12 h (configurable).

## Money definitions used in the CRM

- **Выручка** = box prices − discounts (the delivery fee the customer pays is passed through).
- **Себестоимость** = contents + packaging per box (set on each product).
- **Валовая прибыль** = revenue − cost − delivery the shop paid itself.
- **Чистая прибыль** = gross profit − expenses (ads, packaging, salary…). *"Закупка товара"* is
  shown separately and not subtracted again, because its cost is already counted when a box sells.
- **ROAS** = revenue ÷ ad spend. **Цена заказа** = ad spend ÷ orders. **Конверсия** = orders ÷ new chats.
