const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

// Stripe customer IDs always begin with "cus_".
const CUSTOMER_ID_RE = /^cus_[A-Za-z0-9]{1,255}$/;

function json(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function getOrigin(event) {
  if (process.env.URL) return process.env.URL.replace(/\/$/, '');
  const host = event.headers.host || event.headers.Host;
  const proto = event.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : 'https://flowrise.cloud';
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

  const customerId = payload.customer_id ? String(payload.customer_id).trim() : '';

  if (!customerId) {
    return json(400, {
      error: 'Missing Stripe customer ID. Attach a paid Stripe customer to the portal account before opening billing.',
    });
  }

  // Validate format before sending to Stripe — prevents passing arbitrary
  // user-supplied strings to the Stripe API.
  if (!CUSTOMER_ID_RE.test(customerId)) {
    return json(400, { error: 'Invalid Stripe customer ID format.' });
  }

  const Stripe = require('stripe');
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: '2026-02-25.clover',
  });

  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${getOrigin(event)}/portal.html`,
    });

    return json(200, { url: portalSession.url });
  } catch (error) {
    console.error('Stripe billing portal session failed:', error);
    return json(500, { error: 'Could not create billing portal session.' });
  }
};
