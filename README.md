# Flowrise Platform

AI front desk / receptionist platform for clinics & local service businesses. Marketing site +
client portal + Stripe billing + a working AI receptionist (web chat & SMS). Static site deployed on
**Netlify** with serverless functions.

## Stack
- Static HTML/CSS/JS (no build step) — `index.html`, `pricing.html`, `demo.html`, plus auth/portal pages.
- **Netlify Functions** (`netlify/functions/`): Stripe checkout/webhook/billing-portal/diagnostics,
  form handler, and the AI receptionist (`chat.js`, `sms.js`).
- **Netlify Identity** role-gating for the portal (owner = free GOD account, paid = customers).
- **Anthropic (Claude)** powers the chat + SMS receptionist.

## Local preview
It's a static site — open `index.html` in a browser, or run `npx netlify dev` (once Netlify CLI is
installed) to exercise the functions locally.

## Deploy (Netlify, auto from GitHub)
Connected for continuous deploy: every push to `main` triggers a Netlify build.
- Publish directory: `.` · Functions: `netlify/functions` (set in `netlify.toml`).
- After linking, set the environment variables below in **Netlify → Site settings → Environment variables**.

## Environment variables (all dormant until set)
| Var | Purpose |
|-----|---------|
| `ANTHROPIC_API_KEY` | Chat + SMS receptionist brain (model via `FLOWRISE_LLM_MODEL`). |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Billing + webhook. |
| `FLOWRISE_PROVISIONING_WEBHOOK_URL` | Where captured leads are POSTed (CRM/Zapier/Make). |
| `FLOWRISE_BUSINESS_NAME`, `FLOWRISE_BOOKING_URL`, `FLOWRISE_SMS_KEY` | SMS/chat config. |
| `FLOWRISE_DIAG_KEY` | Guards the diagnostics endpoint. |
| `NETLIFY_IDENTITY_URL`, `NETLIFY_IDENTITY_ADMIN_TOKEN` | Auto-grant the `paid` role on checkout. |

See **`AUTH-SETUP.md`** (Identity + GOD account), **`INTEGRATIONS.md`** (chat/SMS/booking),
**`SECURITY-REVIEW.md`** (hardening), **`flowrise-stripe-launch.md`** (Stripe launch).

## Where we left off (2026-06-02)
- ✅ Marketing site (index/pricing/demo) polished; pricing matches the checkout function.
- ✅ Auth gate via Netlify Identity (portal/onboarding role-gated, fail-closed) + owner GOD account.
- ✅ Security pass: diagnostics endpoint locked, PII leak removed, inputs validated, CSP header added.
- ✅ Working AI receptionist: web-chat widget (live on homepage) + Twilio SMS function, with lead capture.
- ✅ Mobile fixes: centered header logo, hero no longer hidden under the sticky header.
- ✅ Identity widget pinned to the current origin (fixes the `/.netlify/identity` endpoint error).

### Next up
- [ ] Enable Netlify Identity in the dashboard + redeploy; set the `owner` role on the owner account.
- [ ] Add a mobile header CTA (nav buttons are hidden on mobile).
- [ ] Replace placeholder testimonials with honest framing before driving traffic.
- [ ] Embed the chat widget on `pricing.html` / `demo.html` too.
- [ ] Voice channel for the receptionist (Vapi/Retell/Bland + Twilio number).
