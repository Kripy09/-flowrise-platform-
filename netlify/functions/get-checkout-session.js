const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

function json(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

// Only the safe metadata keys success.html is allowed to read client-side.
const SAFE_METADATA_KEYS = ['flowrise_plan', 'billing_cycle', 'business_name'];

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Method not allowed' });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return json(500, {
      error: 'Stripe is not configured yet. Set STRIPE_SECRET_KEY in Netlify environment variables.',
    });
  }

  const params = new URLSearchParams(event.rawQuery || '');
  const sessionId = params.get('session_id');

  if (!sessionId || !sessionId.startsWith('cs_')) {
    return json(400, { error: 'Missing or invalid Stripe Checkout session ID.' });
  }

  const Stripe = require('stripe');
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-02-25.clover',
  });

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['subscription'],
    });

    // Build a safe metadata subset — never return owner_name, lead_problem,
    // source_path or other operational fields to the browser.
    const safeMetadata = {};
    const rawMeta = session.metadata || {};
    for (const key of SAFE_METADATA_KEYS) {
      if (rawMeta[key] !== undefined) safeMetadata[key] = rawMeta[key];
    }

    return json(200, {
      id: session.id,
      customer_id: typeof session.customer === 'string' ? session.customer : session.customer && session.customer.id,
      subscription_id: typeof session.subscription === 'string' ? session.subscription : session.subscription && session.subscription.id,
      // customer_email intentionally omitted — PII not needed client-side
      payment_status: session.payment_status,
      status: session.status,
      metadata: safeMetadata,
    });
  } catch (error) {
    console.error('Stripe checkout retrieval failed:', error);
    return json(500, { error: 'Could not retrieve checkout session.' });
  }
};
