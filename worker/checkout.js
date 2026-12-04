// Online checkout with Razorpay (cards, UPI, net banking, EMI) for priced Rudraksha beads.
//
//   GET  /api/checkout              { enabled, keyId, methods }: whether online payment is on, and which payment
//                                   methods the Razorpay account has (Razorpay's Methods API, cached for an hour)
//   POST /api/order                 cart + delivery details → our order + a Razorpay order to pay
//   POST /api/order/verify          checks the payment signature after Razorpay's checkout closes
//                                   (bead orders and consultation bookings alike)
//   POST /api/razorpay/webhook      Razorpay's server-to-server notice (backup if the browser closes early)
//
// Prices never come from the browser: bead prices from /prices.json (built from src/data/beads.ts), delivery by
// state from /shop-config.json (src/data/site.ts → shipping). Consultation bookings: see consult.js.
// Secrets (Cloudflare → Worker → Settings → Variables and Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET,
// RAZORPAY_WEBHOOK_SECRET. Optional RAZORPAY_API overrides https://api.razorpay.com (local tests only).

import {
  cleanPhone,
  emailOk,
  enabled,
  hmacHex,
  istStamp,
  json,
  notify,
  payMode,
  rupees,
  phoneOk,
  razorpayOrder,
  readJson,
  sameText,
  shopConfig,
  str,
} from "./shared.js";
import { markBookingFailed, markBookingPaid } from "./consult.js";

const MAX_QTY = 10;
const MAX_LINES = 20;
const SIZES = new Set(["normal", "collector"]);

let ready = false;
export async function ensureOrders(db) {
  if (ready) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_no TEXT NOT NULL UNIQUE,     -- IR-YYMMDD-NNNN, shown to the customer
        created_at TEXT NOT NULL,          -- UTC ISO
        status TEXT NOT NULL,              -- created | paid | failed
        amount INTEGER NOT NULL,           -- paise, items + delivery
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
        webhook_at TEXT,                   -- when Razorpay's webhook confirmed the payment
        shipping INTEGER NOT NULL DEFAULT 0, -- delivery charge, paise
        mode TEXT NOT NULL DEFAULT 'test'  -- test | live: which Razorpay keys took the payment
      )`,
    )
    .run();
  // tables made before these columns existed
  // (orders before `mode` existed were all made with test keys)
  for (const col of [
    "webhook_at TEXT",
    "shipping INTEGER NOT NULL DEFAULT 0",
    "mode TEXT NOT NULL DEFAULT 'test'",
    "shipped_at TEXT", // set on /staff/ when the parcel is sent
    "tracking TEXT", // courier and tracking number, from /staff/
  ]) {
    try {
      await db.prepare(`ALTER TABLE orders ADD COLUMN ${col}`).run();
    } catch {
      // column already there
    }
  }
  ready = true;
}

const newOrderNo = () => `IR-${istStamp()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

async function priceList(request, env) {
  const r = await env.ASSETS.fetch(new URL("/prices.json", request.url));
  if (!r.ok) throw new Error("Price list missing");
  return r.json();
}

/** Delivery charge in rupees for a state (same rule as src/lib/pricing.ts). */
export function shippingFee(cfg, state) {
  return cfg.shipping.rates.find((r) => r.states.includes(state))?.fee ?? cfg.shipping.otherFee;
}

function checkCustomer(c) {
  const out = {
    name: str(c?.name, 80),
    phone: cleanPhone(c?.phone),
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
  if (!phoneOk(out.phone)) errors.push("phone");
  if (!emailOk(out.email)) errors.push("email");
  if (out.line1.length < 5) errors.push("line1");
  if (out.city.length < 2) errors.push("city");
  if (out.state.length < 2) errors.push("state");
  if (!/^[1-9]\d{5}$/.test(out.pin)) errors.push("pin");
  if (out.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(out.gstin)) errors.push("gstin");
  return { out, errors };
}

async function createOrder(request, env) {
  if (!enabled(env)) return json({ error: "Online payment is not switched on yet" }, 503);
  const body = await readJson(request);
  if (!body) return json({ error: "Bad request" }, 400);

  const [prices, cfg] = await Promise.all([priceList(request, env), shopConfig(request, env)]);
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

  const shipping = shippingFee(cfg, c.state) * 100; // paise
  const amount = items.reduce((s, i) => s + i.price * i.qty, 0) * 100 + shipping;
  const address = [c.line1, c.line2, c.city, c.state].filter(Boolean).join(", ");
  await ensureOrders(env.DB);

  // our order number first (retry on the rare clash), then the Razorpay order that carries it as receipt
  let orderNo = "";
  for (let i = 0; i < 4 && !orderNo; i++) {
    const n = newOrderNo();
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO orders (order_no, created_at, status, amount, items, name, phone, email, address, pin, gstin, from_ad, shipping, mode)
       VALUES (?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        shipping,
        payMode(env),
      )
      .run();
    if (r.meta.changes === 1) orderNo = n;
  }
  if (!orderNo) return json({ error: "Please try again" }, 500);

  const rzpId = await razorpayOrder(env, amount, orderNo, { order_no: orderNo, phone: c.phone, pin: c.pin });
  if (!rzpId) {
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE order_no = ?").bind(orderNo).run();
    return json({ error: "Payment could not be started. Please try again or order on WhatsApp." }, 502);
  }
  await env.DB.prepare("UPDATE orders SET rzp_order_id = ? WHERE order_no = ?").bind(rzpId, orderNo).run();

  return json({
    orderNo,
    razorpayOrderId: rzpId,
    amount,
    shipping,
    keyId: env.RAZORPAY_KEY_ID,
    prefill: { name: c.name, email: c.email, contact: `+91${c.phone}` },
  });
}

/** Marks a bead order paid; returns its order number, or null if no bead order has this Razorpay order id. */
async function markOrderPaid(env, rzpOrderId, paymentId, viaWebhook) {
  await ensureOrders(env.DB);
  const now = new Date().toISOString();
  // Only the first confirmation (browser check or webhook, whichever comes first) changes the status and sends the alert.
  const first = await env.DB.prepare(
    "UPDATE orders SET status = 'paid', rzp_payment_id = ?, paid_at = COALESCE(paid_at, ?) WHERE rzp_order_id = ? AND status <> 'paid'",
  )
    .bind(paymentId, now, rzpOrderId)
    .run();
  if (viaWebhook)
    await env.DB.prepare("UPDATE orders SET webhook_at = COALESCE(webhook_at, ?) WHERE rzp_order_id = ?")
      .bind(now, rzpOrderId)
      .run();
  const o = await env.DB.prepare("SELECT * FROM orders WHERE rzp_order_id = ?").bind(rzpOrderId).first();
  if (!o) return null;
  if (first.meta.changes === 1) await orderAlert(env, o);
  return o.order_no;
}

async function orderAlert(env, o) {
  let items = [];
  try {
    items = JSON.parse(o.items);
  } catch {}
  const size = { normal: "Normal", collector: "Collector" };
  const city = String(o.address).split(", ").slice(-2, -1)[0] || "";
  const subject = `${o.mode === "test" ? "[TEST] " : ""}New order ${o.order_no} · ${rupees(o.amount)} · ${city}`;
  const text = [
    `A paid order has come in on the website.`,
    ``,
    `Order no.: ${o.order_no}`,
    `Paid: ${rupees(o.amount)} (incl. ${rupees(o.shipping)} delivery)`,
    ``,
    ...items.map(
      (i) => `- ${i.title} (${size[i.size] || i.size}) x ${i.qty} = Rs ${(i.price * i.qty).toLocaleString("en-IN")}`,
    ),
    ``,
    `Customer: ${o.name}`,
    `Phone: +91 ${o.phone}`,
    o.email ? `Email: ${o.email}` : null,
    `Deliver to: ${o.address} - ${o.pin}`,
    o.gstin ? `GSTIN (GST invoice wanted): ${o.gstin}` : null,
    `Razorpay payment id: ${o.rzp_payment_id}`,
    ``,
    `Ship within 2 working days, then mark it shipped on https://indonepalrudraksha.com/staff/`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  await notify(env, subject, text);
}

/** Bead order or consultation booking, whichever this Razorpay order belongs to. */
async function markPaid(env, rzpOrderId, paymentId, viaWebhook = false) {
  return (
    (await markOrderPaid(env, rzpOrderId, paymentId, viaWebhook)) ||
    (await markBookingPaid(env, rzpOrderId, paymentId, viaWebhook))
  );
}

async function verifyPayment(request, env) {
  if (!enabled(env)) return json({ error: "Online payment is not switched on" }, 503);
  const b = await readJson(request, 2000);
  if (!b) return json({ error: "Bad request" }, 400);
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
    await ensureOrders(env.DB);
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE rzp_order_id = ? AND status <> 'paid'")
      .bind(payment.order_id)
      .run();
    await markBookingFailed(env, payment.order_id);
  }
  return new Response(null, { status: 200 });
}

export async function listOrders(env, since) {
  await ensureOrders(env.DB);
  const r = await env.DB.prepare(
    `SELECT order_no, created_at, status, amount, shipping, items, name, phone, email, address, pin, gstin, rzp_payment_id, paid_at, from_ad, webhook_at, mode, shipped_at, tracking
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
