// Online checkout with Razorpay (cards, UPI, net banking, EMI) for priced Rudraksha beads.
//
//   GET  /api/checkout              { enabled, keyId, methods }: whether online payment is on, and which payment
//                                   methods the Razorpay account has (Razorpay's Methods API, cached for an hour)
//   POST /api/order                 cart + delivery details → our order + a Razorpay order to pay
//   POST /api/order/verify          checks the payment signature after Razorpay's checkout closes
//   POST /api/razorpay/webhook      Razorpay's server-to-server notice (backup if the browser closes early)
//   GET  /api/orders?key=…          orders for the private /stats/ page
//
// Prices never come from the browser: they are read from /prices.json, which the site build makes from
// src/data/beads.ts. Delivery is free within India, so the amount is the sum of the items.
// Secrets (Cloudflare → Worker → Settings → Variables and Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET,
// RAZORPAY_WEBHOOK_SECRET. Optional RAZORPAY_API overrides https://api.razorpay.com (local tests only).

const MAX_QTY = 10;
const MAX_LINES = 20;
const SIZES = new Set(["normal", "collector"]);

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const enabled = (env) => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

let ready = false;
async function ensureTable(db) {
  if (ready) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_no TEXT NOT NULL UNIQUE,     -- IR-YYMMDD-NNNN, shown to the customer
        created_at TEXT NOT NULL,          -- UTC ISO
        status TEXT NOT NULL,              -- created | paid | failed
        amount INTEGER NOT NULL,           -- paise
        items TEXT NOT NULL,               -- JSON [{slug,title,size,qty,price}]
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        address TEXT NOT NULL,             -- one line: house/street, area, city, state
        pin TEXT NOT NULL,
        gstin TEXT NOT NULL,
        rzp_order_id TEXT UNIQUE,
        rzp_payment_id TEXT,
        paid_at TEXT,
        from_ad INTEGER NOT NULL DEFAULT 0,
        webhook_at TEXT                    -- when Razorpay's webhook confirmed the payment
      )`,
    )
    .run();
  // tables made before webhook_at existed
  try {
    await db.prepare("ALTER TABLE orders ADD COLUMN webhook_at TEXT").run();
  } catch {
    // column already there
  }
  ready = true;
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const istStamp = (d) => {
  const t = new Date(d.getTime() + 330 * 60000).toISOString();
  return t.slice(2, 4) + t.slice(5, 7) + t.slice(8, 10);
};
const newOrderNo = () => `IR-${istStamp(new Date())}-${String(Math.floor(1000 + Math.random() * 9000))}`;

async function priceList(request, env) {
  const r = await env.ASSETS.fetch(new URL("/prices.json", request.url));
  if (!r.ok) throw new Error("Price list missing");
  return r.json();
}

function checkCustomer(c) {
  const phone = str(c?.phone, 20)
    .replace(/[\s-]/g, "")
    .replace(/^(\+91|91|0)(?=\d{10}$)/, "");
  const out = {
    name: str(c?.name, 80),
    phone,
    email: str(c?.email, 120),
    line1: str(c?.line1, 160),
    line2: str(c?.line2, 160),
    city: str(c?.city, 60),
    state: str(c?.state, 60),
    pin: str(c?.pin, 6),
    gstin: str(c?.gstin, 15).toUpperCase(),
  };
  const errors = [];
  if (out.name.length < 2) errors.push("name");
  if (!/^[6-9]\d{9}$/.test(out.phone)) errors.push("phone");
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) errors.push("email");
  if (out.line1.length < 5) errors.push("line1");
  if (out.city.length < 2) errors.push("city");
  if (out.state.length < 2) errors.push("state");
  if (!/^[1-9]\d{5}$/.test(out.pin)) errors.push("pin");
  if (out.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(out.gstin)) errors.push("gstin");
  return { out, errors };
}

async function createOrder(request, env) {
  if (!enabled(env)) return json({ error: "Online payment is not switched on yet" }, 503);
  const raw = await request.text();
  if (raw.length > 8000) return json({ error: "Too large" }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const prices = await priceList(request, env);
  const items = [];
  for (const l of Array.isArray(body.items) ? body.items.slice(0, MAX_LINES) : []) {
    const p = prices[l?.slug];
    const size = l?.size;
    const qty = Math.round(Number(l?.qty));
    if (!p || !SIZES.has(size) || !(qty >= 1 && qty <= MAX_QTY)) continue;
    items.push({ slug: l.slug, title: p.title, size, qty, price: p[size] });
  }
  if (!items.length) return json({ error: "Your cart is empty or has items that can't be bought online" }, 400);

  const { out: c, errors } = checkCustomer(body.customer);
  if (errors.length) return json({ error: "Please check the highlighted details", fields: errors }, 400);

  const amount = items.reduce((s, i) => s + i.price * i.qty, 0) * 100; // paise
  const address = [c.line1, c.line2, c.city, c.state].filter(Boolean).join(", ");
  await ensureTable(env.DB);

  // our order number first (retry on the rare clash), then the Razorpay order that carries it as receipt
  let orderNo = "";
  for (let i = 0; i < 4 && !orderNo; i++) {
    const n = newOrderNo();
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO orders (order_no, created_at, status, amount, items, name, phone, email, address, pin, gstin, from_ad)
       VALUES (?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        n,
        new Date().toISOString(),
        amount,
        JSON.stringify(items),
        c.name,
        c.phone,
        c.email,
        address,
        c.pin,
        c.gstin,
        body.fromAd ? 1 : 0,
      )
      .run();
    if (r.meta.changes === 1) orderNo = n;
  }
  if (!orderNo) return json({ error: "Please try again" }, 500);

  const api = env.RAZORPAY_API || "https://api.razorpay.com";
  const rz = await fetch(`${api}/v1/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`),
    },
    body: JSON.stringify({
      amount,
      currency: "INR",
      receipt: orderNo,
      notes: { order_no: orderNo, phone: c.phone, pin: c.pin },
    }),
  });
  const rzBody = await rz.json().catch(() => ({}));
  if (!rz.ok || !rzBody.id) {
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE order_no = ?").bind(orderNo).run();
    return json({ error: "Payment could not be started. Please try again or order on WhatsApp." }, 502);
  }
  await env.DB.prepare("UPDATE orders SET rzp_order_id = ? WHERE order_no = ?").bind(rzBody.id, orderNo).run();

  return json({
    orderNo,
    razorpayOrderId: rzBody.id,
    amount,
    keyId: env.RAZORPAY_KEY_ID,
    prefill: { name: c.name, email: c.email, contact: `+91${c.phone}` },
  });
}

async function markPaid(env, rzpOrderId, paymentId, viaWebhook = false) {
  await ensureTable(env.DB);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE orders SET status = 'paid', rzp_payment_id = ?, paid_at = COALESCE(paid_at, ?)${
      viaWebhook ? ", webhook_at = COALESCE(webhook_at, ?)" : ""
    } WHERE rzp_order_id = ?`,
  )
    .bind(...(viaWebhook ? [paymentId, now, now, rzpOrderId] : [paymentId, now, rzpOrderId]))
    .run();
  return env.DB.prepare("SELECT order_no FROM orders WHERE rzp_order_id = ?").bind(rzpOrderId).first("order_no");
}

async function verifyPayment(request, env) {
  if (!enabled(env)) return json({ error: "Online payment is not switched on" }, 503);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const orderId = str(b.razorpay_order_id, 64);
  const paymentId = str(b.razorpay_payment_id, 64);
  const signature = str(b.razorpay_signature, 128);
  const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`);
  if (!orderId || !paymentId || !sameText(expected, signature)) return json({ ok: false }, 400);
  const orderNo = await markPaid(env, orderId, paymentId);
  return json({ ok: true, orderNo });
}

async function webhook(request, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return new Response(null, { status: 503 });
  const raw = await request.text();
  const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
  if (!sameText(expected, request.headers.get("x-razorpay-signature") || ""))
    return new Response(null, { status: 400 });
  let e;
  try {
    e = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const payment = e?.payload?.payment?.entity;
  if ((e.event === "payment.captured" || e.event === "order.paid") && payment?.order_id) {
    await markPaid(env, payment.order_id, payment.id, true);
  } else if (e.event === "payment.failed" && payment?.order_id) {
    await ensureTable(env.DB);
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE rzp_order_id = ? AND status <> 'paid'")
      .bind(payment.order_id)
      .run();
  }
  return new Response(null, { status: 200 });
}

export async function listOrders(env, since) {
  await ensureTable(env.DB);
  const r = await env.DB.prepare(
    `SELECT order_no, created_at, status, amount, items, name, phone, email, address, pin, gstin, rzp_payment_id, paid_at, from_ad, webhook_at
     FROM orders WHERE created_at >= ? ORDER BY id DESC LIMIT 300`,
  )
    .bind(since)
    .all();
  return r.results;
}

// Which payment methods the Razorpay account has switched on (Dashboard → Payment methods), so the checkout page
// offers only working choices. Uses only the public Key Id. null if Razorpay can't be asked; the page then shows all.
let methodsCache = { at: 0, key: "", data: null };
async function accountMethods(env) {
  if (methodsCache.key === env.RAZORPAY_KEY_ID && Date.now() - methodsCache.at < 3600000) return methodsCache.data;
  let data = null;
  try {
    const api = env.RAZORPAY_API || "https://api.razorpay.com";
    const r = await fetch(`${api}/v1/methods`, {
      headers: { authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:`) },
    });
    if (r.ok) {
      const m = await r.json();
      const mins = Object.values(m.emi_options || {})
        .flat()
        .map((o) => Number(o?.min_amount))
        .filter((n) => n > 0);
      data = {
        upi: Boolean(m.upi),
        card: Boolean(m.card),
        netbanking: Boolean(m.netbanking && Object.keys(m.netbanking).length),
        emi: Boolean(m.emi),
        emiMin: mins.length ? Math.min(...mins) : 0, // paise
      };
    }
  } catch {
    data = null;
  }
  methodsCache = { at: Date.now(), key: env.RAZORPAY_KEY_ID, data };
  return data;
}

/** Returns a Response for checkout routes, or null if the path isn't one of them. */
export async function checkoutRoutes(request, env, url) {
  const p = url.pathname;
  if (p === "/api/checkout" && request.method === "GET") {
    if (!enabled(env)) return json({ enabled: false, keyId: "", methods: null });
    return json({ enabled: true, keyId: env.RAZORPAY_KEY_ID, methods: await accountMethods(env) });
  }
  if (p === "/api/order" && request.method === "POST") return createOrder(request, env);
  if (p === "/api/order/verify" && request.method === "POST") return verifyPayment(request, env);
  if (p === "/api/razorpay/webhook" && request.method === "POST") return webhook(request, env);
  return null;
}
