-- Polls /api/poll/instagram every 20 seconds (fallback for when Meta doesn't deliver DM webhooks).
-- The endpoint does nothing unless polling is switched on in the CRM (Ещё → Подключение Instagram).
-- Before running: store the same value as Vercel's CRON_SECRET in the Vault (never commit it):
--   select vault.create_secret('<CRON_SECRET>', 'mywarmbox_cron_secret', 'Bearer secret for /api/poll/instagram');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'mywarmbox-instagram-poll',
  '20 seconds',
  $job$
  select net.http_post(
    url := 'https://mywarmbox-nuraalys-projects.vercel.app/api/poll/instagram',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mywarmbox_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
  $job$
);
