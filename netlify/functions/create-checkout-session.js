const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const PLAN_CONFIG = {
  starter: {
    name: 'Front Desk Starter',
    setup: 50000,
    monthly: 20000,
    quarterly: 57000,
    annual: 200000,
    description: 'Missed-call recovery, one to two channels, lead summaries, portal status, and one booking flow.',
  },
  growth: {
    name: 'Front Desk Growth',
    setup: 75000,
    monthly: 35000,
    quarterly: 99700,
    annual: 350000,
    description: 'Calls, SMS, website chat, booking logic, qualification, portal activity, and CRM or inbox handoff.',
  },
  pro: {
    name: 'Front Desk Pro',
    setup: 120000,
    monthly: 60000,
    quarterly: 171000,
    annual: 600000,
    description: 'Multi-channel AI front desk platform with advanced summaries, reporting review, account visibility, and priority support.',
  },
};

const BILLING_CONFIG = {
  monthly: { interval: 'month', interval_count: 1, label: 'Monthly care' },
  quarterly: { interval: 'month', interval_count: 3, label: 'Quarterly care' },
  annual: { interval: 'year', interval_count: 1, label: 'Annual care' },
};

// Basic email sanity check — Stripe will do full validation, but we
// reject obviously malformed values before they reach the API.
const EMAIL_RE = /^[^\s@]{1,254}@[^\s@]+\.[^\s@]{2,}$/;

function json(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function getOrigin(event) {
  if (process.env.URL) return process.env.URL.replace(/\/$/, '');
  const host = event.headers.host || event.headers.Host;
  const proto = event.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : 'https://flowrise.cloud';
}

function cleanMetadataValue(value) {
  return String(value || '').trim().slice(0, 450);
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return json(500, {
      error: 'Stripe is not configured yet. Set STRIPE_SECRET_KEY in Netlify environment variables.',
    });
  }

  let payload = {};
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (error) {
    return json(400, { error: 'Invalid request body' });
  }

  const planKey = String(payload.plan || 'growth').toLowerCase();
  const billingKey = String(payload.billing || 'monthly').toLowerCase();
  const plan = PLAN_CONFIG[planKey];
  const billing = BILLING_CONFIG[billingKey];

  if (!plan || !billing) {
    return json(400, { error: 'Invalid plan or billing cycle' });
  }

  // Validate optional email if provided — reject rather than forward garbage.
  const rawEmail = payload.email ? String(payload.email).trim() : undefined;
  if (rawEmail && !EMAIL_RE.test(rawEmail)) {
    return json(400, { error: 'Invalid email address' });
  }

  const Stripe = require('stripe');
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-02-25.clover',
  });

  const origin = getOrigin(event);
  const checkoutMetadata = {
    flowrise_plan: planKey,
    billing_cycle: billingKey,
    source: 'flowrise_pricing',
    source_path: cleanMetadataValue(payload.source_path || '/pricing.html'),
    owner_name: cleanMetadataValue(payload.owner_name),
    business_name: cleanMetadataValue(payload.business_name),
    lead_problem: cleanMetadataValue(payload.lead_problem),
  };

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer_email: rawEmail || undefined,
      client_reference_id: checkoutMetadata.business_name || checkoutMetadata.owner_name || undefined,
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      success_url: `${origin}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing.html?checkout=cancelled`,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: plan[billingKey],
            recurring: {
              interval: billing.interval,
              interval_count: billing.interval_count,
            },
            product_data: {
              name: `${plan.name} - ${billing.label}`,
              description: plan.description,
            },
          },
        },
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: plan.setup,
            product_data: {
              name: `${plan.name} setup`,
              description: 'One-time Flowrise onboarding, channel connection, routing rules, portal setup, and launch configuration.',
            },
          },
        },
      ],
      metadata: checkoutMetadata,
      subscription_data: {
        metadata: checkoutMetadata,
      },
    });

    return json(200, { url: session.url });
  } catch (error) {
    console.error('Stripe checkout session failed:', error);
    return json(500, { error: 'Could not create checkout session.' });
  }
};
