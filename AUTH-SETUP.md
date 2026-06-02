# Flowrise — Auth, the GOD account & the paywall

The portal is gated **server-side** by Netlify Identity roles (see `netlify.toml`). Only visitors
whose Identity session carries the `owner` or `paid` role can load `portal.html` / `onboarding.html`;
everyone else is redirected to `login.html`. It **fails closed** — until Identity is enabled, the
portal is not reachable.

## How it works
- `login.html` / `register.html` use the Netlify Identity widget (real signup/login).
- `assets/flowrise-auth.js` keeps the `nf_jwt` cookie fresh so Netlify can evaluate roles, wires the
  login/signup/logout buttons, and (on the portal) bounces anyone not signed in.
- `netlify.toml` redirects enforce the gate: `Role = ["owner","paid"]` serves the page; otherwise → login.
- `stripe-webhook.js` grants the **`paid`** role automatically after `checkout.session.completed`.

## 1. Enable Identity (required — one time)
Netlify dashboard → your site → **Identity → Enable Identity**.
- Registration: **Open** lets paying customers create their own login (recommended for self-serve).
  Switch to **Invite only** if you'd rather hand-create every client.

## 2. Create YOUR GOD account (free, full access — only you)
1. Go to the live site → **Login → Create account**, sign up with **juanpas1902@gmail.com** and confirm the email.
2. Netlify dashboard → **Identity → click your user → Edit roles → add `owner` → Save.**
3. Done. The `owner` role bypasses payment forever. Because Identity verifies the email, only the
   person who controls that inbox gets owner access — it's exclusively yours.

> Want zero-click owner setup? You can also set roles in bulk via the Identity Admin API, but the
> dashboard toggle above is the simplest and is a one-time action.

## 3. Auto-grant `paid` to real customers (optional but recommended)
Set two env vars in **Site settings → Environment variables**:
- `NETLIFY_IDENTITY_URL` = `https://<your-domain>/.netlify/identity`
- `NETLIFY_IDENTITY_ADMIN_TOKEN` = an Identity admin / personal access token
Then after a customer pays **and** creates a portal login with the same email, the webhook adds the
`paid` role and the portal unlocks. If these aren't set, just assign roles manually in the dashboard.

## 4. Stripe env (already required by the functions)
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (webhook → `/.netlify/functions/stripe-webhook`),
and optionally `FLOWRISE_DIAG_KEY` (the diagnostics endpoint now 404s without the matching
`x-flowrise-diag-key` header). See `SECURITY-REVIEW.md`.

## Security note
This is real server-side gating (not just hidden links). The portal HTML is still a static file, so
treat it as non-secret UI; never put real customer data directly in `portal.html` — load it at runtime
for the authenticated user. Live lead/call data should come from an authenticated API keyed to the user.
