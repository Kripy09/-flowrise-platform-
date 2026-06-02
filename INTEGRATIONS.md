# Flowrise — integrations & env vars

The platform now delivers the AI receptionist over **web chat** and **SMS**, with lead capture
and optional booking. All integrations are dormant until their env vars are set in
**Netlify → Site settings → Environment variables**.

## Functions
| Function | Purpose |
|----------|---------|
| `chat.js` | Web-chat receptionist (used by `assets/flowrise-widget.js`). Answers, qualifies, captures leads, offers booking. |
| `sms.js`  | SMS receptionist — point a Twilio number's inbound webhook here. |
| `submission-created.js` | Netlify form → lead (Meta CAPI + optional portal forward). |
| `create-checkout-session.js`, `stripe-webhook.js`, `create-billing-portal-session.js`, `get-checkout-session.js`, `stripe-diagnostics.js` | Stripe billing. |

## Env vars
- `ANTHROPIC_API_KEY` — **required** for chat + SMS to answer (model defaults to `claude-haiku-4-5-20251001`, override with `FLOWRISE_LLM_MODEL`). Without it, both degrade to a friendly "team will follow up" message.
- `FLOWRISE_PROVISIONING_WEBHOOK_URL` (or `PROVISIONING_WEBHOOK_URL`) — where captured leads are POSTed (your CRM/Zapier/Make). Used by chat, sms, and the Stripe webhook.
- `FLOWRISE_BUSINESS_NAME` — business name the SMS bot uses (web chat takes it from the widget's `data-flowrise-business`).
- `FLOWRISE_BOOKING_URL` — optional scheduling link (Cal.com/Calendly/Google) the chat offers when a visitor wants to book.
- `FLOWRISE_SMS_KEY` — optional shared secret; if set, the SMS webhook must be called as `/.netlify/functions/sms?key=THATVALUE` (put it in the Twilio webhook URL) to reject random callers.
- Stripe: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. Auth/roles: see `AUTH-SETUP.md`. Diagnostics: `FLOWRISE_DIAG_KEY` (see `SECURITY-REVIEW.md`).

## Set up the SMS receptionist (Twilio)
1. Buy/registered a Twilio number → **Phone Numbers → your number → Messaging → "A message comes in"**.
2. Set it to **Webhook**, **HTTP POST**, URL: `https://<your-domain>/.netlify/functions/sms`
   (recommended: append `?key=<FLOWRISE_SMS_KEY>`).
3. Set `ANTHROPIC_API_KEY` (+ optionally `FLOWRISE_BUSINESS_NAME`, `FLOWRISE_PROVISIONING_WEBHOOK_URL`).
4. Text the number — Rise replies and every texter is captured as a lead (their number is the phone).
   *Inbound replies use TwiML (no Twilio API key needed). Outbound/proactive SMS would need the Twilio API + credentials — a future add.*

## Embed the web-chat widget on a client site
```html
<script src="https://<your-domain>/assets/flowrise-widget.js"
        data-flowrise-business="Bright Dental"
        data-flowrise-api="https://<your-domain>" defer></script>
```
(On the Flowrise site itself it's already embedded; `data-flowrise-api` can be omitted for same-origin.)

## Connector activations done in-session (Claude side, not the deployed site)
- **Gmail:** the 4-email cold sequence created as drafts in your inbox (templates with `{{tokens}}`).
- **Gamma:** a sales pitch deck generated → see your Gamma account.
- **Semrush:** not available on the current plan (https://www.semrush.com/mcp-access).
