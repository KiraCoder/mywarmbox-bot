# Task: connect Instagram and WhatsApp to the MyWarmBox bot

You are a browser agent working in the shop owner's own Chrome, next to them. Your job is to set up
the Meta (Facebook) side so the MyWarmBox sales bot can receive and answer Instagram Direct and
WhatsApp messages. The bot server and CRM are already built and running; only Meta is left.

Work step by step. After each part, tell the human what you did and what you saw. **Read the safety
rules first.**

---

## Safety rules (always)

1. **Never type passwords, 2FA codes or card numbers yourself.** When a login, security check,
   2FA code or payment form appears, stop and ask the human to do it, then continue.
2. **Secrets go to one place only:** the Vercel environment-variables page below. Never paste a
   token or secret into a chat, a document, a message, a search box or any other website.
   In your summaries, write only the variable *names*, never their values.
3. **Ask before accepting legal terms** (Meta Platform Terms, WhatsApp Business terms) or anything
   that costs money. Show the human what it is, and continue only after they say yes.
4. **WhatsApp warning, the most important rule:** the shop's WhatsApp number is in daily use in
   the *WhatsApp Business* app on the owner's phone. **Do NOT register that number on the
   WhatsApp Cloud API in any way that would remove it from the app.** Only continue with a flow
   that says it keeps the WhatsApp Business app working ("Coexistence" / "Connect your existing
   WhatsApp Business app" / "scan a QR code with the WhatsApp Business app"). If you can't find
   that option, **stop** and report back. Never delete or migrate the number, and never use the
   owner's *personal* WhatsApp number for the shop.
5. Never delete any Meta app, Page, business portfolio, Instagram account or WhatsApp account.
6. If a page keeps failing (e.g. "too many redirects"), don't loop for more than 2–3 tries:
   follow the troubleshooting section, then report.

---

## Facts you need

| What | Value |
|---|---|
| Bot / CRM site | `https://mywarmbox-nuraalys-projects.vercel.app` |
| Privacy policy URL (also data deletion instructions) | `https://mywarmbox-nuraalys-projects.vercel.app/privacy` |
| Instagram webhook callback URL | `https://mywarmbox-nuraalys-projects.vercel.app/api/webhooks/instagram` |
| WhatsApp webhook callback URL | `https://mywarmbox-nuraalys-projects.vercel.app/api/webhooks/whatsapp` |
| Webhook verify token | Already saved in Vercel as `META_VERIFY_TOKEN`. Open the env page below, click the eye icon on `META_VERIFY_TOKEN` to reveal it, and type exactly that value in Meta's "Verify token" field. |
| Vercel environment variables page | `https://vercel.com/nuraalys-projects/mywarmbox/settings/environment-variables` |
| Vercel deployments page | `https://vercel.com/nuraalys-projects/mywarmbox/deployments` |
| Meta developer site | `https://developers.facebook.com` |
| Business account | Log in with the owner's **Facebook** account (not Instagram). |

**Secrets to add in Vercel** (each one: Environments = **Production** and **Preview**; mark as **Sensitive**):

| Vercel variable name | Where it comes from |
|---|---|
| `IG_ACCESS_TOKEN` | Meta app → Instagram → *API setup with Instagram login* → "Generate token" for the shop's Instagram account (long-lived token) |
| `IG_APP_SECRET` | Meta app → Instagram → *API setup with Instagram login* → **Instagram app secret** (NOT the Facebook app secret) |
| `WA_ACCESS_TOKEN` | Permanent **System User** token (Business settings → Users → System users) with `whatsapp_business_messaging` + `whatsapp_business_management` |
| `WA_PHONE_NUMBER_ID` | Meta app → WhatsApp → API Setup → **Phone number ID** of the shop number (a long number, not the phone number itself) |
| `WA_APP_SECRET` | Meta app → App settings → Basic → **App secret** |

When adding a variable that already exists, edit it instead of creating a duplicate.

---

## Part 0: Check the basics (ask the human)

1. On the phone: the shop's Instagram must be a **Professional** account (Business or Creator).
   Instagram → ☰ → Settings and activity → "For professionals" / "Account type and tools".
   If it's personal, the human switches it to **Business** (category e.g. "Shopping & retail").
2. On the phone: Instagram → Settings → **Messages and story replies → Message controls →
   Connected tools → "Allow access to messages" = ON**. Without this, the bot gets no DMs.
3. On the phone: the WhatsApp Business app version must be **2.24.17 or newer**
   (WhatsApp Business → Settings → Help → App info). Update it if older.
4. The shop number (WhatsApp Business) and the owner's personal WhatsApp must be **different numbers**.

## Part 1: Create the Meta developer account and app

1. Open `https://developers.facebook.com`, log in with the owner's Facebook (the human types the password).
2. If asked, register as a developer (confirm email/phone; the human handles codes).
3. **My Apps → Create app**. Name: `MyWarmBox Bot`. Contact email: the owner's email.
   - Use case: choose the one that includes **Instagram messaging / "Manage messaging & content on Instagram"**
     if offered; otherwise **Other → Business** app type.
   - If it asks to connect a business portfolio: pick the shop's business if one exists, otherwise
     choose "I don't want to connect a business portfolio yet" (we can connect it in Part 3).
4. **App settings → Basic**:
   - Privacy Policy URL: `https://mywarmbox-nuraalys-projects.vercel.app/privacy`
   - User data deletion: choose "Data deletion instructions URL", use the same `/privacy` URL.
   - Category: Shopping (or Business). Save.

## Part 2: Instagram Direct

1. In the app dashboard: **Add product → Instagram → "API setup with Instagram login"**
   (NOT the older "Instagram Basic Display", and not "with Facebook login").
2. **Step "Generate access tokens"**: click **Add account** → the human logs in to the **shop's**
   Instagram → approve permissions. Then click **Generate token** next to the shop account,
   copy it, and save it in Vercel as `IG_ACCESS_TOKEN`.
3. Copy the **Instagram app secret** shown on the same page (click Show) → Vercel `IG_APP_SECRET`.
4. **Redeploy now** (see "Redeploy" below) so the server knows the token before Meta checks the webhook.
5. **Configure webhooks** (same page, step 2):
   - Callback URL: `https://mywarmbox-nuraalys-projects.vercel.app/api/webhooks/instagram`
   - Verify token: the value of `META_VERIFY_TOKEN` from Vercel
   - Click **Verify and save**. It must succeed. If it fails: check the token matches exactly,
     and that the redeploy finished.
   - Subscribe the webhook field **`messages`** (turn it on). Also subscribe to webhooks for the
     shop account if there's a per-account toggle.
6. At the top of the dashboard, switch **App mode → Live** (it may ask for the privacy URL again).
7. If Meta says `instagram_business_manage_messages` needs App Review / Advanced Access, don't
   submit anything yet. Report it to the human.

## Part 2B: Instagram with "Unified login" (new Meta apps since late 2026). Do this if Part 2's option is missing

Meta no longer offers "API setup with Instagram login" to new apps. The bot server supports the new
"Unified login" (Facebook Login for Business + business system-user token, graph.facebook.com).
It detects the mode from the token automatically (tokens starting with `EAA` = Unified login).

1. **Vercel variables** (Production + Preview, Sensitive). The owner pastes the values herself:
   - `IG_ACCESS_TOKEN` = the never-expiring **System User token** for app `MyWarmBox Bot`.
   - `IG_APP_SECRET` = the **Facebook App Secret** (App settings → Basic → App secret). Meta signs
     Instagram webhooks with it.
2. **Token permissions.** Regenerate the System User token (Business settings → System users →
   `mywarmbox-bot` → Generate new token → app `MyWarmBox Bot`, never expires) and tick every one of
   these that is offered: `instagram_basic`, `instagram_manage_messages`, `pages_show_list`,
   `pages_messaging`, `pages_manage_metadata`, `business_management`.
   If the `pages_*` or `business_management` ones are not in the list: open the app → **Facebook Login
   for Business → Configurations → Edit** the "Instagram API (Unified login)" configuration (or the
   app's **Use cases → Customize**) and add them there, then generate the token again.
   Make sure the system user has the **Facebook Page** linked to @mywarmbox.kg assigned with
   **Messages** (or full control), and the Instagram account with **Messages**.
3. **Redeploy** (see "Redeploy" below).
4. **Webhook**: Use cases → Instagram → API setup with Unified login → **Configure webhooks**:
   - Callback URL `https://mywarmbox-nuraalys-projects.vercel.app/api/webhooks/instagram`
   - Verify token = value of `META_VERIFY_TOKEN` from Vercel → **Verify and save**
   - Subscribe the field **`messages`** (and `messaging_postbacks` if listed).
5. **Subscribe the account from the CRM**: the owner opens the CRM → **Ещё → Подключение Instagram**
   → presses **«Подписать на сообщения»**. The page shows green ✓ / red ✗ checks with Meta's exact
   error text. If the Page / Instagram IDs are "—", fill them in the form at the bottom
   (Page ID from the Facebook Page's About section; Instagram ID `17841465379859296`) and save.
6. On the phone: Instagram → Settings → Messages and story replies → Message controls →
   Connected tools → **Allow access to messages = ON**.
7. **Test** from an Instagram account that is an **Instagram tester** of the app (roles → Instagram
   testers; the tester accepts the invite in Instagram → Settings → Apps and websites).
   While the app has only Standard Access, Meta delivers DMs only from people with a role on the app.
8. **Real customers** need **Advanced Access** for `instagram_manage_messages` (and the `pages_*`
   permissions used): App Review → Permissions and features → Request advanced access. Meta
   usually requires **Business Verification** of the portfolio first (Business settings → Security
   Center → Start verification) and a screen recording of the bot answering a tester's DM. Prepare
   it and show the human before submitting anything.
9. Report: the CRM diagnostics screen results (copy the text, no tokens), and what Meta says about
   access levels.

## Part 3: WhatsApp (keep the WhatsApp Business app working!)

1. In the app dashboard: **Add product → WhatsApp → Set up**. If asked for a business portfolio,
   create or choose the shop's business (name: MyWarmBox; owner's name and email).
2. **Add the shop's phone number using Coexistence only**: look for "Connect your existing
   WhatsApp Business app", "Use a number already on the WhatsApp Business app" or a QR-code flow
   that is scanned from WhatsApp Business on the phone (WhatsApp Business → Settings → Linked
   devices / "Connect to a platform"). The human scans the QR code and approves sharing chat history if asked.
   - **If the only option is a normal "Add phone number" with SMS/voice verification, STOP.**
     That flow can disconnect the number from the WhatsApp Business app. Report back to the human
     with what options you see. Do not continue.
3. When the number is connected: **WhatsApp → API Setup** → copy the **Phone number ID** of the
   shop number → Vercel `WA_PHONE_NUMBER_ID`.
4. **App settings → Basic → App secret** (Show; the human may need to re-enter the password) →
   Vercel `WA_APP_SECRET`.
5. Permanent token: go to **Business settings** (`https://business.facebook.com/settings`) →
   **Users → System users → Add**, name `mywarmbox-bot`, role **Admin**.
   - **Assign assets**: the app `MyWarmBox Bot` (full control) and the WhatsApp account (full control).
   - **Generate new token**: app `MyWarmBox Bot`, expiration **Never**, permissions
     `whatsapp_business_messaging` and `whatsapp_business_management`. Copy → Vercel `WA_ACCESS_TOKEN`.
   - If business.facebook.com shows "too many redirects", see Troubleshooting; as a fallback the
     human can do this step in the **Meta Business Suite** phone app, or you can use the
     temporary token on the API Setup page *only to test* (it expires in 24 h). Tell the human.
6. **Redeploy** (see below).
7. **WhatsApp → Configuration → Webhook → Edit**:
   - Callback URL: `https://mywarmbox-nuraalys-projects.vercel.app/api/webhooks/whatsapp`
   - Verify token: the value of `META_VERIFY_TOKEN`
   - **Verify and save**, then in **Webhook fields** subscribe to **`messages`** and
     **`smb_message_echoes`** (this one lets the bot notice when the owner replies from the phone).
8. Ask the human whether to add a payment method in WhatsApp Manager. It's only needed for paid
   template messages; answering customers is free. Don't add a card yourself.

## Redeploy (after changing Vercel variables)

Open `https://vercel.com/nuraalys-projects/mywarmbox/deployments` → the top **Production**
deployment → **⋯ → Redeploy** → confirm. Wait until the status is **Ready** (about 1–2 minutes).

## Part 4: Finish in the CRM

Open `https://mywarmbox-nuraalys-projects.vercel.app` (the human logs in). Go to
**Ещё → Настройки бота** and check that **«Ваш личный WhatsApp»** holds the owner's *personal*
number with country code (e.g. `996555123456`), then **Сохранить**.

## Part 5: Test with the human

1. From a different Instagram account, send the shop a DM: `Салам, кандай бокстор бар?`
   The bot should answer in Kyrgyz within ~10 seconds (box names in Russian).
2. From a different phone, write to the shop's WhatsApp: `Здравствуйте, сколько стоит доставка в Ош?`
   The bot should answer in Russian with a price range.
3. The owner sends `отчет` from her personal WhatsApp to the shop number → she should get today's summary.
4. In the CRM, **Чаты** should show both conversations.

If the bot doesn't answer: re-check the webhook was verified and the fields subscribed, the app is
**Live**, "Allow access to messages" is ON in Instagram, and the redeploy finished after the last
variable change.

## Troubleshooting: "too many redirects" on Meta pages

- Try `https://developers.facebook.com` first; Instagram setup doesn't need business.facebook.com.
- Use a fresh Chrome profile or Incognito with no extensions; turn off any VPN/proxy.
- Open `https://facebook.com` and look for a pending security check or "confirm your identity"
  notice; the human completes it, then retry.
- Try another network (phone hotspot).
- For Business settings / System users, the **Meta Business Suite** phone app is a fallback.

## Final report to the human

List: which parts are done, which Vercel variables were set (**names only**), whether both
webhooks show as verified with the right fields, the app mode (Live/Development), and anything
that stopped you (with the exact message on screen).
