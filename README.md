# MyWarmBox — sales bot + CRM

Instagram/WhatsApp sales bot (Russian + Kyrgyz, powered by Claude) with a mobile CRM:
stock, orders, unit economics, expenses, analytics, daily/weekly WhatsApp reports.

- **Setup:** see [SETUP.md](SETUP.md)
- Stack: Next.js 16 (Vercel) · Supabase Postgres · Anthropic Claude API · Meta Graph API
- `npm run dev` · `npm test` · `npm run typecheck` · `npm run build`

Code map:
- `supabase/migrations/` — schema and the atomic `create_order` / `cancel_order` stock functions
- `src/lib/bot/` — prompt, tools, agent loop, message pipeline, owner commands
- `src/lib/channels/` — Instagram and WhatsApp API clients and webhook parsers
- `src/lib/economics.ts` — unit economics and analytics math (tested in `tests/`)
- `src/app/(crm)/` — CRM screens · `src/app/api/` — webhooks and cron jobs
