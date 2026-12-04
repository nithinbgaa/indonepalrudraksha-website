// The team's page (/staff/): paid orders to ship and consultations to hold, with their own password (STAFF_KEY;
// the owner's STATS_KEY works too). Click and ad numbers stay on /stats/, which needs STATS_KEY.
//
//   GET  /api/staff?key=…            paid orders (last 60 days) and paid consultations (from 7 days ago)
//   POST /api/staff/order             { key, orderNo, shipped, tracking }  mark an order shipped (or undo)
//   POST /api/staff/booking           { key, bookingNo, done }             mark a consultation done (or undo)
// Slot blocking: /api/slots/block in consult.js accepts the staff key too.

import { ensureOrders } from "./checkout.js";
import { ensureBookings } from "./consult.js";
import { istDay, json, MAIL_TO, notify, readJson, staffKeyOk, str } from "./shared.js";

const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function overview(url, env) {
  if (!env.STAFF_KEY && !env.STATS_KEY) return json({ error: "STAFF_KEY is not set in Cloudflare" }, 503);
  if (!staffKeyOk(env, url.searchParams.get("key"))) return json({ error: "Wrong password" }, 401);
  await Promise.all([ensureOrders(env.DB), ensureBookings(env.DB)]);
  const today = istDay();
  const [orders, bookings] = await Promise.all([
    env.DB.prepare(
      `SELECT order_no, paid_at, amount, shipping, items, name, phone, email, address, pin, gstin, rzp_payment_id, mode, shipped_at, tracking
       FROM orders WHERE status = 'paid' AND paid_at >= ? ORDER BY paid_at DESC LIMIT 300`,
    )
      .bind(new Date(Date.now() - 60 * 86400000).toISOString())
      .all(),
    env.DB.prepare(
      `SELECT booking_no, paid_at, day, slot, amount, name, phone, email, dob, tob, pob, notes, rzp_payment_id, mode, done_at
       FROM bookings WHERE status = 'paid' AND day >= ? ORDER BY day, slot LIMIT 300`,
    )
      .bind(addDays(today, -7))
      .all(),
  ]);
  return json({ today, orders: orders.results, bookings: bookings.results });
}

async function markOrder(request, env) {
  const b = await readJson(request, 2000);
  if (!b) return json({ error: "Bad request" }, 400);
  if (!staffKeyOk(env, b.key)) return json({ error: "Wrong password" }, 401);
  await ensureOrders(env.DB);
  const r = await env.DB.prepare(
    "UPDATE orders SET shipped_at = ?, tracking = ? WHERE order_no = ? AND status = 'paid'",
  )
    .bind(b.shipped ? new Date().toISOString() : null, b.shipped ? str(b.tracking, 120) : null, str(b.orderNo, 20))
    .run();
  return r.meta.changes === 1 ? json({ ok: true }) : json({ error: "Order not found" }, 404);
}

async function markBooking(request, env) {
  const b = await readJson(request, 2000);
  if (!b) return json({ error: "Bad request" }, 400);
  if (!staffKeyOk(env, b.key)) return json({ error: "Wrong password" }, 401);
  await ensureBookings(env.DB);
  const r = await env.DB.prepare("UPDATE bookings SET done_at = ? WHERE booking_no = ? AND status = 'paid'")
    .bind(b.done ? new Date().toISOString() : null, str(b.bookingNo, 20))
    .run();
  return r.meta.changes === 1 ? json({ ok: true }) : json({ error: "Booking not found" }, 404);
}

async function testEmail(request, env) {
  const b = await readJson(request, 2000);
  if (!b || !staffKeyOk(env, b.key)) return json({ error: "Wrong password" }, 401);
  const sent = await notify(
    env,
    "Test alert from the website",
    `This is a test of the order and consultation alerts from indonepalrudraksha.com.\nNew paid orders and bookings will arrive at ${MAIL_TO} like this.`,
  );
  return sent
    ? json({ ok: true, to: MAIL_TO })
    : json({ error: "Email could not be sent (check Email Routing in Cloudflare)" }, 502);
}

/** Returns a Response for staff routes, or null if the path isn't one of them. */
export async function staffRoutes(request, env, url) {
  const p = url.pathname;
  if (p === "/api/staff" && request.method === "GET") return overview(url, env);
  if (p === "/api/staff/order" && request.method === "POST") return markOrder(request, env);
  if (p === "/api/staff/booking" && request.method === "POST") return markBooking(request, env);
  if (p === "/api/staff/test-email" && request.method === "POST") return testEmail(request, env);
  return null;
}
