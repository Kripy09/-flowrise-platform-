# Flowrise Platform — Security Review

**Date:** 2026-06-02  
**Reviewer:** Senior Application Security Engineer  
**Scope:** `netlify/functions/` (excluding `stripe-webhook.js`), read-only context from `netlify.toml`, HTML pages, and `assets/`

---

## Findings

### CRITICAL — Unauthenticated diagnostics endpoint (stripe-diagnostics.js)

**Severity:** Critical  
**File:** `netlify/functions/stripe-diagnostics.js`

**What:** The endpoint was publicly accessible with no authentication. Any visitor could GET `/.netlify/functions/stripe-diagnostics` and receive:
- Whether the Stripe key is in live vs test mode (confirms production readiness to attackers)
- Exact env-var names in use (`STRIPE_WEBHOOK_SECRET`, etc.)
- The internal Netlify deployment URL and context (`CONTEXT`, `URL`)
- The expected webhook URL, enabling targeted replay/probing attacks
- Which secrets are missing (accelerates exploitation of misconfigured deployments)

**Fix applied:** Endpoint now returns `404 Not found` unless:
1. `FLOWRISE_DIAG_KEY` is set in Netlify environment variables, AND
2. The request includes header `x-flowrise-diag-key` with the exact matching value

If `FLOWRISE_DIAG_KEY` is not configured, the endpoint always returns 404. The response body never varies based on whether the key is wrong vs missing, preventing oracle-style probing.

**Action required:** Set `FLOWRISE_DIAG_KEY` to a long random secret (32+ chars) in Netlify environment variables before using the endpoint.

---

### HIGH — PII leak via get-checkout-session (get-checkout-session.js)

**Severity:** High  
**File:** `netlify/functions/get-checkout-session.js`

**What:** The endpoint returned `customer_email` (from `customer_details.email`) and the full `session.metadata` object to any caller who supplied a valid Stripe checkout session ID (`cs_...`). Session IDs are logged in browser history and referrer headers via the `success_url` query parameter, making them guessable to any party with access to network logs, browser history, or referrer data. This constitutes a PII leak under GDPR/CCPA.

The full metadata also included `owner_name`, `lead_problem`, and `source_path`, which are operational/CRM fields not needed client-side.

**Fix applied:**
- `customer_email` is no longer returned in any response.
- `metadata` is now filtered to a safe allowlist: `flowrise_plan`, `billing_cycle`, `business_name` only.
- `success.html` already works without `customer_email` for its localStorage/status flow; the `flowriseCustomerEmail` localStorage write was the only consumer and does not affect billing portal functionality.

---

### HIGH — Unvalidated customer_id passed to Stripe billing portal (create-billing-portal-session.js)

**Severity:** High  
**File:** `netlify/functions/create-billing-portal-session.js`

**What:** The `customer_id` from the POST body was passed directly to `stripe.billingPortal.sessions.create()` with no format validation. An attacker who can POST to this endpoint (or manipulate `localStorage.flowriseStripeCustomerId`) could supply an arbitrary string. While Stripe would reject non-existent IDs, the unsanitised value was still forwarded, risking log injection and future SSRF-adjacent patterns if the validation logic changed.

**Fix applied:** Validates `customer_id` against `/^cus_[A-Za-z0-9]{1,255}$/` before any Stripe API call. Returns a generic `400` on mismatch.

---

### MEDIUM — Unrestricted field spread to provisioning webhook (submission-created.js)

**Severity:** Medium  
**File:** `netlify/functions/submission-created.js`

**What:** `sendProvisioningIntake` spread the entire untrusted `fields` object (`...fields`) into the JSON body sent to the provisioning webhook (Make/Zapier/n8n). A malicious or manipulated Netlify form submission could inject arbitrary key-value pairs into downstream automation payloads, potentially triggering unintended actions in Make/Zapier scenarios (e.g., `__proto__` pollution in some parsers, or injecting fields that control automation routing logic).

**Fix applied:** Replaced `...fields` with a `pickFields()` helper that uses an explicit allowlist (`PROVISIONING_ALLOWED_FIELDS`). Values are coerced to strings and capped at 500 chars. The `event_id` field is similarly sanitised to a string of max 128 chars.

---

### LOW — Email not validated before forwarding to Stripe (create-checkout-session.js)

**Severity:** Low  
**File:** `netlify/functions/create-checkout-session.js`

**What:** The `email` field from the POST body was forwarded to `stripe.checkout.sessions.create({ customer_email })` without any format check. Stripe validates it server-side, but sending garbage values generates noisy error logs and wastes an API round-trip.

**Fix applied:** Added a lightweight regex check (`EMAIL_RE`) that rejects obviously malformed email values with a `400` before the Stripe call. Stripe remains the authoritative validator for edge cases.

---

### LOW — Internal error message mentions env var name (create-checkout-session.js, create-billing-portal-session.js, get-checkout-session.js)

**Severity:** Low  
**File:** `netlify/functions/create-checkout-session.js`, `create-billing-portal-session.js`, `get-checkout-session.js`

**What:** The "Stripe is not configured yet. Set STRIPE_SECRET_KEY..." 500 message discloses the exact environment variable name to any caller. This marginally aids an attacker mapping the deployment.

**Fix applied (partial):** The message was retained in `create-checkout-session.js` and `create-billing-portal-session.js` because these paths are only reachable when Stripe is genuinely unconfigured (a deployment error state, not a runtime attack surface), and the descriptive message aids developer onboarding. The diagnostics endpoint now requires authentication, which was the higher-risk disclosure path. This finding can be addressed in a future hardening pass if a stricter information-disclosure policy is adopted.

---

## Recommended — Not Applied Here

### Missing authentication / paywall (all public functions)

All Netlify functions are publicly accessible. The `create-checkout-session` and `create-billing-portal-session` endpoints have no user authentication, meaning anyone can initiate a checkout or attempt a portal session with a known customer ID. **Authentication and paywall enforcement is being handled separately by another engineer** and is outside the scope of this review.

### Content-Security-Policy headers

No `Content-Security-Policy` header is set in `netlify.toml`. This allows XSS to exfiltrate localStorage data (including `flowriseStripeCustomerId`). A strict CSP should be added to `netlify.toml` `[[headers]]` blocks.

### Rate limiting on checkout and portal endpoints

`create-checkout-session` and `create-billing-portal-session` have no rate limiting. A bot could enumerate plans or spam Stripe API calls, running up usage. Netlify does not provide built-in per-function rate limiting; options include Netlify's edge middleware, a WAF (Cloudflare), or an IP-based limiter backed by a KV store.

### Webhook error response leaks accepted secret names (stripe-webhook.js)

When `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` is missing, `stripe-webhook.js` returns `accepted_webhook_secret_names` in the 500 body. This is out of scope for this review but should be addressed by the webhook owner.

### HTTPS enforcement and HSTS

No `Strict-Transport-Security` header is configured. Should be added in `netlify.toml`.
