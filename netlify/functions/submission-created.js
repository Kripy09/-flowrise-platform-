// Optional Netlify Forms hook. It can:
// - send onboarding intake details to a provisioning webhook
// - send a server-side "Lead" event to the Meta Conversions API
// If the env vars are missing, the hook exits cleanly and the form still works.
//
// Required Netlify env vars (Site settings > Environment variables):
//   META_PIXEL_ID    your Meta Pixel ID
//   META_CAPI_TOKEN  Conversions API access token (Events Manager > Settings)
// Optional: META_TEST_EVENT_CODE  (while testing in Events Manager > Test events)
// Optional: FLOWRISE_PROVISIONING_WEBHOOK_URL  (Make/Zapier/n8n/Slack/CRM webhook)

const crypto = require('crypto');
const sha256 = (v) => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');

// Explicit allowlist of field names forwarded to the provisioning webhook.
// Never spread untrusted form fields wholesale — pick only what downstream
// systems need so unknown/injected keys are silently dropped.
const PROVISIONING_ALLOWED_FIELDS = [
  'owner_name',
  'business_name',
  'owner_email',
  'business_phone',
  'business_type',
  'business',
  'lead_problem',
  'launch_channels',
  'flowrise_plan',
  'billing_cycle',
];

function getFormName(payload, fields) {
  return payload.form_name || payload.formName || fields['form-name'] || fields.form_name || fields.formName || '';
}

function pickFields(fields, allowed) {
  const result = {};
  for (const key of allowed) {
    if (fields[key] !== undefined) result[key] = String(fields[key]).trim().slice(0, 500);
  }
  return result;
}

async function sendProvisioningIntake(fields, eventId) {
  const webhookUrl = process.env.FLOWRISE_PROVISIONING_WEBHOOK_URL || process.env.PROVISIONING_WEBHOOK_URL;

  if (!webhookUrl) {
    console.log('Provisioning intake skipped: FLOWRISE_PROVISIONING_WEBHOOK_URL not set.');
    return;
  }

  const safeFields = pickFields(fields, PROVISIONING_ALLOWED_FIELDS);

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'flowrise.onboarding.submitted',
        created_at: new Date().toISOString(),
        event_id: eventId,
        ...safeFields,
      }),
    });
    console.log('Provisioning intake response:', res.status);
  } catch (e) {
    console.error('Provisioning intake failed:', e);
  }
}

exports.handler = async (event) => {
  let fields = {}, eventId, formName = '';
  try {
    const body = JSON.parse(event.body || '{}');
    const payload = body.payload || {};
    fields = payload.data || {};
    // event_id may come from the form data or from the submission payload id;
    // strip to a safe string to avoid forwarding arbitrary objects.
    const rawEventId = fields.event_id || payload.id;
    eventId = rawEventId ? String(rawEventId).trim().slice(0, 128) : undefined;
    formName = getFormName(payload, fields);
  } catch (e) {
    console.error('Bad submission payload:', e);
    return { statusCode: 200, body: 'Bad payload' };
  }

  if (formName === 'flowrise-onboarding-intake') {
    await sendProvisioningIntake(fields, eventId);
  }

  const PIXEL_ID = process.env.META_PIXEL_ID;
  const TOKEN = process.env.META_CAPI_TOKEN;
  if (!PIXEL_ID || !TOKEN) {
    console.log('CAPI skipped: META_PIXEL_ID or META_CAPI_TOKEN not set.');
    return { statusCode: 200, body: 'Submission hook completed without CAPI' };
  }

  const userData = {};
  const email = fields.email || fields.owner_email;
  const phone = fields.phone || fields.business_phone;

  if (email) userData.em = [sha256(email)];
  if (phone) userData.ph = [sha256(String(phone).replace(/[^0-9]/g, ''))];
  if (fields.name) {
    const parts = String(fields.name).trim().split(/\s+/);
    userData.fn = [sha256(parts[0])];
    if (parts.length > 1) userData.ln = [sha256(parts.slice(1).join(' '))];
  }

  const data = {
    data: [{
      event_name: 'Lead',
      event_time: Math.floor(Date.now() / 1000),
      action_source: 'website',
      event_source_url: 'https://flowrise.cloud/',
      event_id: eventId,
      user_data: userData,
      custom_data: {
        content_name: formName === 'flowrise-onboarding-intake' ? 'Flowrise Paid Onboarding Intake' : 'Flowrise Agency Demo or Pilot Request',
        business_type: fields.business || fields.business_name || undefined,
        problem: fields.problem || fields.lead_problem || fields.launch_channels || undefined,
      },
    }],
  };
  if (process.env.META_TEST_EVENT_CODE) data.test_event_code = process.env.META_TEST_EVENT_CODE;

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${PIXEL_ID}/events?access_token=${TOKEN}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
    );
    console.log('CAPI response:', res.status, await res.text());
    return { statusCode: 200, body: 'CAPI Lead sent' };
  } catch (e) {
    console.error('CAPI request failed:', e);
    return { statusCode: 200, body: 'CAPI error (logged)' };
  }
};
