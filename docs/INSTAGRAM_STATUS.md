# Instagram DMs: status and plan (2026-11-28)

## What works
- Token (system user `mywarmbox-bot`, Unified login) is valid with `instagram_basic` + `instagram_manage_messages`.
- Meta sees the shop account @mywarmbox.kg (17841465379859296); account subscription to `messages` succeeded.
- Webhook URL verified; Meta's dashboard test reached the server with a valid signature.
- App is Live; tester nura.keee accepted; "Allow access to messages" is ON (Запросы на переписку → Подключённые инструменты).

## What doesn't
- Real DMs never arrive as webhooks.

## Why (research)
- Same symptom reported by other developers on new 2026 apps that are forced into "Unified login":
  comments webhooks arrive, but `messages` webhooks never do, even from Instagram testers, with the app Live
  and the account subscribed. Still unresolved, with no Meta reply:
  https://github.com/diwennee/openreply/issues/138 (opened 2026-11-26), see also issue #104.
- In that report, new DMs DO appear within seconds via `GET /{ig-id}/conversations?platform=instagram`.

## Fix in place: inbox polling (built, OFF by default)
- Supabase cron (`mywarmbox-instagram-poll`, every 20 s) → `POST /api/poll/instagram` (CRON_SECRET from Vault).
- When switched on, it reads new messages via the conversations API and feeds them to the same bot pipeline.
  Dedupe by message id; it starts from "now", so old chats are never answered.
- Switch: CRM → Ещё → Подключение Instagram → «Включить проверку входящих». The page also shows
  «Чтение переписок (conversations)» (can the token read DMs?) and the last poll result.

## Tomorrow's test
1. Open Ещё → Подключение Instagram: check the «Чтение переписок» line is ✓.
2. Tap «Включить проверку входящих».
3. DM @mywarmbox.kg from nura.keee → the bot should reply within ~30 s.
4. Optional extra test: DM from the owner's personal Instagram if it is linked to her Facebook
   (the admin role). Some developers think only Facebook-account roles count for webhooks.

## If polling can't read conversations
- Options: Meta App Review for Advanced Access (needs business verification of portfolio "_liakar"),
  or ManyChat as a bridge (~$15/month; External Request has a ~10 s limit, so async replies through their API).
