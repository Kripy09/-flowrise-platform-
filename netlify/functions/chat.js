// Flowrise AI receptionist (web chat). Answers, qualifies, and captures leads.
// Calls the Anthropic Messages API server-side (key never reaches the browser).
// Env: ANTHROPIC_API_KEY (required), FLOWRISE_LLM_MODEL (optional),
//      FLOWRISE_PROVISIONING_WEBHOOK_URL / PROVISIONING_WEBHOOK_URL (optional lead sink).

const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  // Embeddable on client sites → allow cross-origin POST.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function leadField(raw, key) {
  const match = new RegExp(`${key}\\s*=\\s*"([^"]*)"`).exec(raw);
  return match ? match[1].trim() : '';
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return json(503, { error: 'Chat is not configured yet.' });

  let payload = {};
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (error) {
    return json(400, { error: 'Invalid request body' });
  }

  const business = String(payload.business || 'this business').slice(0, 80);
  let messages = Array.isArray(payload.messages) ? payload.messages : [];
  messages = messages
    .map((m) => ({
      role: m && m.role === 'assistant' ? 'assistant' : 'user',
      content: String((m && m.content) || '').slice(0, 2000),
    }))
    .filter((m) => m.content)
    .slice(-12);
  while (messages.length && messages[0].role === 'assistant') messages = messages.slice(1);
  if (messages.length === 0) return json(400, { error: 'No message provided' });

  const bookingUrl = process.env.FLOWRISE_BOOKING_URL || '';
  const system =
    `You are Rise, the friendly, professional AI receptionist for ${business}. ` +
    'Answer briefly (1-3 sentences), help the visitor, qualify them, and collect their name, ' +
    'phone number, reason for reaching out, and — if they want an appointment — a preferred day/time. ' +
    'Do not invent prices, hours, or availability — offer to have the team confirm. ' +
    (bookingUrl ? `If they want to book, share this scheduling link: ${bookingUrl} . ` : '') +
    'As soon as you have at least a name AND a phone number, ' +
    'append exactly one marker on its own final line then a short friendly closing. Marker format: ' +
    '[[LEAD name="..." phone="..." intent="..." when="..."]]. Use when="" if no time was discussed. ' +
    'Never mention or explain the marker to the visitor.';

  let reply;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.FLOWRISE_LLM_MODEL || 'claude-haiku-4-5-20251001',
        max_tokens: 400,
        system,
        messages,
      }),
    });
    if (!res.ok) {
      console.error('Anthropic error:', res.status, await res.text());
      return json(502, { error: 'Assistant is temporarily unavailable.' });
    }
    const data = await res.json();
    reply = (data.content || [])
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('')
      .trim();
  } catch (error) {
    console.error('Chat request failed:', error);
    return json(502, { error: 'Assistant error.' });
  }

  // Lead capture: parse + strip the marker, forward to the provisioning webhook if set.
  let captured = false;
  const marker = reply.match(/\[\[LEAD([^\]]*)\]\]/);
  if (marker) {
    const lead = {
      name: leadField(marker[1], 'name'),
      phone: leadField(marker[1], 'phone'),
      intent: leadField(marker[1], 'intent'),
      when: leadField(marker[1], 'when'),
      business,
    };
    reply = reply.replace(/\[\[LEAD[^\]]*\]\]/, '').replace(/\n{3,}/g, '\n\n').trim();
    const hook = process.env.FLOWRISE_PROVISIONING_WEBHOOK_URL || process.env.PROVISIONING_WEBHOOK_URL;
    if (hook && (lead.name || lead.phone)) {
      try {
        await fetch(hook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'flowrise.chat.lead', created_at: new Date().toISOString(), ...lead }),
        });
        captured = true;
      } catch (error) {
        console.error('Lead forward failed:', error);
      }
    }
  }

  return json(200, { reply, captured });
};
