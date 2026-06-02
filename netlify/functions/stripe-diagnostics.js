const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const WEBHOOK_SECRET_NAMES = [
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_WEBHOOK_SIGNING_SECRET',
  'STRIPE_ENDPOINT_SECRET',
];

const PROVISIONING_WEBHOOK_NAMES = [
  'FLOWRISE_PROVISIONING_WEBHOOK_URL',
  'PROVISIONING_WEBHOOK_URL',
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

function getOrigin(event) {
  if (process.env.URL) return process.env.URL.replace(/\/$/, '');
  const host = event.headers.host || event.headers.Host;
  const proto = event.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : 'https://flowrise.cloud';
}

function getStripeMode(secret) {
  if (!secret) return 'missing';
  if (secret.startsWith('sk_live_')) return 'live';
  if (secret.startsWith('sk_test_')) return 'test';
  return 'unknown';
}

function getHeader(headersObject, name) {
  const target = name.toLowerCase();
  const match = Object.keys(headersObject || {}).find((key) => key.toLowerCase() === target);
  return match ? headersObject[match] : undefined;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Method not allowed' });
  }

  // Require a secret key to access diagnostics. If FLOWRISE_DIAG_KEY is not
  // set or the header does not match, return 404 to avoid leaking that this
  // endpoint even exists to unauthorised callers.
  const diagKey = process.env.FLOWRISE_DIAG_KEY;
  if (!diagKey) {
    return json(404, { error: 'Not found' });
  }

  const providedKey = getHeader(event.headers, 'x-flowrise-diag-key');
  if (!providedKey || providedKey !== diagKey) {
    return json(404, { error: 'Not found' });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = getFirstEnv(WEBHOOK_SECRET_NAMES);
  const provisioningWebhook = getFirstEnv(PROVISIONING_WEBHOOK_NAMES);
  const missing = [];

  if (!stripeSecret) missing.push('STRIPE_SECRET_KEY');
  if (!webhookSecret.value) missing.push('STRIPE_WEBHOOK_SECRET');

  return json(200, {
    ok: missing.length === 0,
    stripe_secret_configured: Boolean(stripeSecret),
    stripe_mode: getStripeMode(stripeSecret),
    webhook_secret_configured: Boolean(webhookSecret.value),
    webhook_secret_env_name: webhookSecret.name || null,
    accepted_webhook_secret_names: WEBHOOK_SECRET_NAMES,
    provisioning_webhook_configured: Boolean(provisioningWebhook.value),
    provisioning_webhook_env_name: provisioningWebhook.name || null,
    accepted_provisioning_webhook_names: PROVISIONING_WEBHOOK_NAMES,
    missing,
    expected_webhook_url: `${getOrigin(event)}/.netlify/functions/stripe-webhook`,
    expected_unsigned_webhook_post_status: missing.length === 0 ? 400 : 500,
    netlify_context: process.env.CONTEXT || null,
    netlify_url: process.env.URL || null,
  });
};
