// Money & Minutes Worker: serves the static site (dist/) and a small API.
//   GET  /api/progress          -> { raised, target, supporters }
//   GET  /api/geo               -> { country }  (from Cloudflare, used to pick Razorpay or Dodo)
//   POST /api/webhooks/razorpay -> counts captured Razorpay payments
//   POST /api/webhooks/dodo     -> counts succeeded Dodo Payments payments
// Secrets (set in Cloudflare, never in code): RAZORPAY_WEBHOOK_SECRET, DODO_WEBHOOK_SECRET.

const TARGET_INR = 400000;

// Rough rupee value of one unit of each currency, for counting foreign payments toward the goal.
const INR_PER_UNIT = { INR: 1, USD: 85, EUR: 92, GBP: 108, AED: 23, SAR: 22.5, QAR: 23, KWD: 276, OMR: 220, BHD: 225, SGD: 63, AUD: 55, CAD: 61, MYR: 19 };

const json = (data, init = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(init.headers || {}) },
  });

const enc = new TextEncoder();

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toInr(amountMinor, currency) {
  const rate = INR_PER_UNIT[(currency || '').toUpperCase()];
  if (!rate) return 0;
  return Math.round((amountMinor / 100) * rate);
}

async function record(env, { id, provider, amountMinor, currency }) {
  const inr = toInr(amountMinor, currency);
  await env.DB.prepare(
    'INSERT OR IGNORE INTO payments (id, provider, amount_minor, currency, amount_inr) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, provider, amountMinor, currency.toUpperCase(), inr).run();
}

// Razorpay: X-Razorpay-Signature is hex HMAC-SHA256 of the raw body with the webhook secret.
async function razorpay(request, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ error: 'not configured' }, { status: 503 });
  const body = await request.text();
  const given = request.headers.get('x-razorpay-signature') || '';
  const expected = toHex(await hmac(enc.encode(env.RAZORPAY_WEBHOOK_SECRET), body));
  if (!safeEqual(given, expected)) return json({ error: 'bad signature' }, { status: 401 });

  const event = JSON.parse(body);
  const p = event?.payload?.payment?.entity;
  if (event.event === 'payment.captured' && p?.id) {
    await record(env, { id: `rzp_${p.id}`, provider: 'razorpay', amountMinor: p.amount, currency: p.currency || 'INR' });
  }
  return json({ ok: true });
}

// Dodo Payments uses Standard Webhooks: signature = base64 HMAC-SHA256 of "id.timestamp.body",
// keyed with the base64 part of the whsec_ secret. Header may hold several "v1,<sig>" values.
async function dodo(request, env) {
  if (!env.DODO_WEBHOOK_SECRET) return json({ error: 'not configured' }, { status: 503 });
  const body = await request.text();
  const id = request.headers.get('webhook-id') || '';
  const ts = request.headers.get('webhook-timestamp') || '';
  const sigs = (request.headers.get('webhook-signature') || '').split(' ').map((s) => s.split(',')[1]).filter(Boolean);
  if (!id || !ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return json({ error: 'stale' }, { status: 401 });

  const key = fromB64(env.DODO_WEBHOOK_SECRET.replace(/^whsec_/, ''));
  const expected = toB64(await hmac(key, `${id}.${ts}.${body}`));
  if (!sigs.some((s) => safeEqual(s, expected))) return json({ error: 'bad signature' }, { status: 401 });

  const event = JSON.parse(body);
  const d = event?.data || {};
  if (event.type === 'payment.succeeded' && d.payment_id) {
    // Prefer what was settled to the account; fall back to what the buyer paid.
    const amountMinor = d.settlement_amount ?? d.total_amount;
    const currency = d.settlement_amount != null ? d.settlement_currency : d.currency;
    await record(env, { id: `dodo_${d.payment_id}`, provider: 'dodo', amountMinor, currency: currency || 'USD' });
  }
  return json({ ok: true });
}

async function progress(env) {
  const row = await env.DB.prepare('SELECT COALESCE(SUM(amount_inr), 0) AS raised, COUNT(*) AS supporters FROM payments').first();
  return json(
    { raised: row.raised, target: TARGET_INR, supporters: row.supporters },
    { headers: { 'cache-control': 'public, max-age=15' } }
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    // Send www to the bare domain.
    if (url.hostname === 'www.moneyandminutes.online') {
      url.hostname = 'moneyandminutes.online';
      return Response.redirect(url.toString(), 301);
    }

    try {
      if (pathname === '/api/progress' && method === 'GET') return await progress(env);
      if (pathname === '/api/geo' && method === 'GET') return json({ country: request.cf?.country || null });
      if (pathname === '/api/webhooks/razorpay' && method === 'POST') return await razorpay(request, env);
      if (pathname === '/api/webhooks/dodo' && method === 'POST') return await dodo(request, env);
      if (pathname.startsWith('/api/')) return json({ error: 'not found' }, { status: 404 });
    } catch (err) {
      console.error(err);
      return json({ error: 'server error' }, { status: 500 });
    }
    return env.ASSETS.fetch(request);
  },
};
