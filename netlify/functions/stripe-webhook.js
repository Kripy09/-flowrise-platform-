const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const WEBHOOK_SECRET_NAMES = [
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_WEBHOOK_SIGNING_SECRET',
  'STRIPE_ENDPOINT_SECRET',
];

function json(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function getFirstEnv(names) {
  const name = names.find((envName) => Boolean(process.env[envName]));
  return {
    name,
    value: name ? process.env[name] : undefined,
  };
}

function getHeader(headersObject, name) {
  const target = name.toLowerCase();
  const match = Object.keys(headersObject || {}).find((key) => key.toLowerCase() === target);
  return match ? headersObject[match] : undefined;
}

function getRawBody(event) {
  if (event.isBase64Encoded) {
    return Buffer.from(event.body || '', 'base64');
  }

  return Buffer.from(event.body || '', 'utf8');
}

function logProvisioningSignal(session) {
  const metadata = session.metadata || {};
  const signal = {
    session_id: session.id,
    customer_id: session.customer,
    subscription_id: session.subscription,
    customer_email: session.customer_details && session.customer_details.email,
    payment_status: session.payment_status,
    flowrise_plan: metadata.flowrise_plan,
    billing_cycle: metadata.billing_cycle,
    owner_name: metadata.owner_name,
    business_name: metadata.business_name,
    lead_problem: metadata.lead_problem,
  };

  console.log('Flowrise checkout completed:', signal);
  return signal;
}

// Grant the "paid" Netlify Identity role to the paying customer's account so
// the portal role-gate (see netlify.toml) lets them in. Best-effort + env-gated:
// requires NETLIFY_IDENTITY_URL (e.g. https://flowrise.cloud/.netlify/identity)
// and NETLIFY_IDENTITY_ADMIN_TOKEN (an Identity admin/personal access token).
// The customer must have created a portal login with the same email.
async function grantPaidRole(email) {
  if (!email) return;
  let base = process.env.NETLIFY_IDENTITY_URL;
  const token = process.env.NETLIFY_IDENTITY_ADMIN_TOKEN;
  if (!base || !token) {
    console.log('Paid-role grant skipped: NETLIFY_IDENTITY_URL / NETLIFY_IDENTITY_ADMIN_TOKEN not set.');
    return;
  }
  base = base.replace(/\/$/, '');
  const auth = { Authorization: `Bearer ${token}` };
  try {
    const listRes = await fetch(`${base}/admin/users?per_page=1000`, { headers: auth });
    if (!listRes.ok) {
      console.error('Identity admin list failed:', listRes.status);
      return;
    }
    const data = await listRes.json();
    const users = (data && data.users) || [];
    const target = users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
    if (!target) {
      console.log('Paid-role grant: no Identity user yet for', email, '(they must create a portal login).');
      return;
    }
    const roles = ((target.app_metadata && target.app_metadata.roles) || []).slice();
    if (roles.indexOf('paid') === -1) roles.push('paid');
    const upd = await fetch(`${base}/admin/users/${target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ app_metadata: { roles } }),
    });
    console.log('Paid-role grant for', email, '->', upd.status);
  } catch (error) {
    console.error('Paid-role grant error:', error);
  }
}

async function sendProvisioningNotification(signal) {
  const webhookUrl = process.env.FLOWRISE_PROVISIONING_WEBHOOK_URL || process.env.PROVISIONING_WEBHOOK_URL;

  if (!webhookUrl) {
    console.log('Flowrise provisioning notification skipped: no webhook URL configured.');
    return;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'flowrise.checkout.completed',
        created_at: new Date().toISOString(),
        ...signal,
      }),
    });
    console.log('Flowrise provisioning notification response:', res.status);
  } catch (error) {
    console.error('Flowrise provisioning notification failed:', error);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method not allowed' });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = getFirstEnv(WEBHOOK_SECRET_NAMES);
  const missing = [];

  if (!stripeSecret) missing.push('STRIPE_SECRET_KEY');
  if (!webhookSecret.value) missing.push('STRIPE_WEBHOOK_SECRET');

  if (missing.length > 0) {
    return json(500, {
      error: 'Stripe webhook is not configured. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.',
      missing,
      accepted_webhook_secret_names: WEBHOOK_SECRET_NAMES,
    });
  }

  const signature = getHeader(event.headers, 'stripe-signature');
  if (!signature) {
    return json(400, { error: 'Missing Stripe-Signature header.' });
  }

  const Stripe = require('stripe');
  const stripe = new Stripe(stripeSecret, {
    apiVersion: '2026-02-25.clover',
  });

  let stripeEvent;
  try {
    stripeEvent = stripe.webhooks.constructEvent(
      getRawBody(event),
      signature,
      webhookSecret.value
    );
  } catch (error) {
    console.error('Stripe webhook signature verification failed:', error.message);
    return json(400, { error: `Webhook signature verification failed: ${error.message}` });
  }

  switch (stripeEvent.type) {
    case 'checkout.session.completed': {
      const completedSession = stripeEvent.data.object;
      await grantPaidRole(completedSession.customer_details && completedSession.customer_details.email);
      await sendProvisioningNotification(logProvisioningSignal(completedSession));
      break;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'invoice.payment_failed':
      console.log('Flowrise billing event:', {
        type: stripeEvent.type,
        object_id: stripeEvent.data.object && stripeEvent.data.object.id,
        customer_id: stripeEvent.data.object && stripeEvent.data.object.customer,
      });
      break;
    default:
      console.log('Unhandled Stripe event:', stripeEvent.type);
      break;
  }

  return json(200, { received: true });
};
