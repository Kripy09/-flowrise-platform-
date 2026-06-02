// Flowrise SMS receptionist. Point a Twilio number's "A MESSAGE COMES IN" webhook
// (POST) at: /.netlify/functions/sms   (optionally add ?key=YOUR_SECRET and set
// FLOWRISE_SMS_KEY to reject random callers). Replies via TwiML — no Twilio SDK
// needed. The texter's number (From) is captured as the lead phone automatically.
// Env: ANTHROPIC_API_KEY (brain), FLOWRISE_BUSINESS_NAME, FLOWRISE_SMS_KEY (opt),
//      FLOWRISE_PROVISIONING_WEBHOOK_URL / PROVISIONING_WEBHOOK_URL (lead sink).

function twiml(message) {
  const safe = String(message || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    body: `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${safe}</Message></Response>`,
  };
}

function parseForm(event) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

async function forwardLead(lead) {
  const hook = process.env.FLOWRISE_PROVISIONING_WEBHOOK_URL || process.env.PROVISIONING_WEBHOOK_URL;
  if (!hook) return;
  try {
    await fetch(hook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'flowrise.sms.lead', created_at: new Date().toISOString(), ...lead }),
    });
  } catch (error) {
    console.error('SMS lead forward failed:', error);
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  // Optional shared-secret guard (Twilio can't send custom headers; use ?key= in the webhook URL).
  if (process.env.FLOWRISE_SMS_KEY) {
    const key = new URLSearchParams(event.rawQuery || '').get('key');
    if (key !== process.env.FLOWRISE_SMS_KEY) {
      return { statusCode: 403, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Forbidden' }) };
    }
  }

  const form = parseForm(event);
  const from = form.From || '';
  const body = (form.Body || '').slice(0, 1000);
  const business = process.env.FLOWRISE_BUSINESS_NAME || 'Flowrise';

  // Every inbound text is a lead — the phone number is already known.
  await forwardLead({ name: '', phone: from, intent: body.slice(0, 200), message: body, business, source: 'sms' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !body) {
    return twiml(`Thanks for texting ${business}! A team member will follow up shortly. How can we help?`);
  }

  const system =
    `You are Rise, the SMS receptionist for ${business}. Reply in ONE short, friendly SMS (under 320 chars). ` +
    `Answer the question, qualify the texter, and collect their name and reason for reaching out (their phone is already known). ` +
    `Do not invent prices, hours, or availability — offer to have the team confirm or book them in.`;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.FLOWRISE_LLM_MODEL || 'claude-haiku-4-5-20251001',
        max_tokens: 200,
        system,
        messages: [{ role: 'user', content: body }],
      }),
    });
    if (!res.ok) {
      console.error('Anthropic SMS error:', res.status, await res.text());
      return twiml(`Thanks for reaching ${business}! Someone will text you right back.`);
    }
    const data = await res.json();
    const reply = (data.content || []).filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('').trim();
    return twiml(reply || `Thanks for reaching ${business}! Someone will text you right back.`);
  } catch (error) {
    console.error('SMS handler failed:', error);
    return twiml(`Thanks for reaching ${business}! Someone will text you right back.`);
  }
};
