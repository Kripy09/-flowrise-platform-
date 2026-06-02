# Flowrise Stripe Launch Checklist

## Required Netlify environment variables

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`

Use Stripe test keys first. Switch to live keys only after the full test flow works.

## Stripe webhook endpoint

Create a Stripe webhook endpoint:

```text
https://flowrise.cloud/.netlify/functions/stripe-webhook
```

Subscribe to these events:

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

Copy the endpoint signing secret from Stripe and save it in Netlify as `STRIPE_WEBHOOK_SECRET`.

If Netlify already has a similarly named value, the deployed function also accepts:

- `STRIPE_WEBHOOK_SIGNING_SECRET`
- `STRIPE_ENDPOINT_SECRET`

The preferred name is still `STRIPE_WEBHOOK_SECRET`.

## Diagnostics

After each deploy, open:

```text
https://flowrise.cloud/.netlify/functions/stripe-diagnostics
```

This endpoint does not expose secret values. It only reports whether Stripe runtime configuration is visible to the deployed Netlify Functions.

The healthy response is:

```json
{
  "ok": true,
  "stripe_secret_configured": true,
  "webhook_secret_configured": true,
  "expected_unsigned_webhook_post_status": 400
}
```

## Test flow

1. Deploy the latest Flowrise bundle to Netlify.
2. Open `https://flowrise.cloud/pricing.html`.
3. Click a plan and complete Stripe Checkout in test mode.
4. Confirm Stripe redirects to `/success.html?session_id=...`.
5. Open the portal preview and click `Open billing portal`.
6. Confirm the Stripe webhook logs show `Flowrise checkout completed`.

## What the webhook currently does

The webhook verifies Stripe signatures, accepts the core billing events, and logs the provisioning signal:

- Stripe session ID
- Stripe customer ID
- Subscription ID
- Customer email
- Flowrise plan
- Billing cycle
- Owner name
- Business name
- Lead problem

The next production step is to replace the provisioning log with a real account record in Supabase, Airtable, Attio, or another CRM/database.

## Optional provisioning webhook

To send every paid checkout into Make, Zapier, Slack, Airtable, Attio, or n8n, add this Netlify environment variable:

```text
FLOWRISE_PROVISIONING_WEBHOOK_URL
```

The Stripe webhook will POST:

- `event`
- `created_at`
- `session_id`
- `customer_id`
- `subscription_id`
- `customer_email`
- `payment_status`
- `flowrise_plan`
- `billing_cycle`
- `owner_name`
- `business_name`
- `lead_problem`

This is optional. If the env var is missing, checkout still works and the event is logged in Netlify Function logs.

The onboarding intake form uses the same webhook URL and sends:

- `event`
- `created_at`
- `stripe_session_id`
- `stripe_customer_id`
- `stripe_subscription_id`
- `flowrise_plan`
- `business_name`
- `website`
- `business_phone`
- `owner_email`
- `launch_channels`
- `calendar_link`
- `services`
- `business_rules`
- `restricted_answers`
