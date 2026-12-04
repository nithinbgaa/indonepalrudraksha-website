// Horoscope consultation booking with Razorpay (UPI, cards and net banking only).
//
//   GET  /api/slots                       which slots are taken in the bookable weeks: paid bookings, payments in
//                                         progress (held for HOLD_MINUTES) and slots blocked by staff. No names.
//   POST /api/booking                     slot + customer and birth details → our booking + a Razorpay order
//   GET  /api/consultations?key=…         bookings and blocked slots for the private /stats/ page
//   POST /api/slots/block                 staff block or free a slot (e.g. booked on WhatsApp) { key, day, slot, block, note }
//
// Payment is confirmed through /api/order/verify and the webhook in checkout.js, which call markBookingPaid.
// The fee is read from /shop-config.json (src/data/site.ts): `fee` until `offerEnds` (IST), then `regularFee`.

import {
  cleanPhone,
  emailOk,
  enabled,
  istDay,
  istStamp,
  json,
  notify,
  payMode,
  rupees,
  phoneOk,
  razorpayOrder,
  readJson,
  shopConfig,
  staffKeyOk,
  str,
} from "./shared.js";

const HOLD_MINUTES = 15; // a slot stays reserved this long while its payment is in progress
const IST = 330 * 60000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

let ready = false;
export async function ensureBookings(db) {
  if (ready) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_no TEXT NOT NULL UNIQUE,   -- CB-YYMMDD-NNNN, shown to the customer
        created_at TEXT NOT NULL,          -- UTC ISO
        status TEXT NOT NULL,              -- created | paid | failed
        day TEXT NOT NULL,                 -- consultation date, IST, YYYY-MM-DD
        slot INTEGER NOT NULL,             -- start, minutes from midnight IST
        amount INTEGER NOT NULL,           -- paise
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT NOT NULL,
        dob TEXT NOT NULL,                 -- date of birth, YYYY-MM-DD
        tob TEXT NOT NULL,                 -- time of birth HH:MM, or "" if not known
        pob TEXT NOT NULL,                 -- place of birth
        notes TEXT NOT NULL,
        rzp_order_id TEXT UNIQUE,
        rzp_payment_id TEXT,
        paid_at TEXT,
        webhook_at TEXT,
        from_ad INTEGER NOT NULL DEFAULT 0,
        mode TEXT NOT NULL DEFAULT 'test'  -- test | live: which Razorpay keys took the payment
      )`,
    )
    .run();
  // Bookings made before this column existed were all made with test keys (live keys came later).
  for (const col of ["mode TEXT NOT NULL DEFAULT 'test'", "done_at TEXT"]) {
    try {
      await db.prepare(`ALTER TABLE bookings ADD COLUMN ${col}`).run();
    } catch {
      // column already there
    }
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS bookings_day ON bookings(day, slot)").run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS slot_blocks (
        day TEXT NOT NULL,
        slot INTEGER NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (day, slot)
      )`,
    )
    .run();
  ready = true;
}

const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const holdSince = () => new Date(Date.now() - HOLD_MINUTES * 60000).toISOString();
/** Bookable range: today (IST) to the end of the last week the page shows. */
const range = (cfg) => {
  const from = istDay();
  return { from, to: addDays(from, (cfg.consultation.weeksAhead + 1) * 7 + 6) };
};
const feeToday = (c) => (istDay() <= c.offerEnds ? c.fee : c.regularFee);

/** {"2026-12-05": [660, 930], …}: slots that can't be booked (paid, being paid, or blocked). */
/** Test bookings only take slots for testers, so real visitors never see them. */
async function takenSlots(env, from, to, mode) {
  await ensureBookings(env.DB);
  const r = await env.DB.prepare(
    `SELECT day, slot FROM bookings
       WHERE day BETWEEN ?1 AND ?2 AND mode = ?4 AND (status = 'paid' OR (status = 'created' AND created_at > ?3))
     UNION SELECT day, slot FROM slot_blocks WHERE day BETWEEN ?1 AND ?2`,
  )
    .bind(from, to, holdSince(), mode)
    .all();
  const taken = {};
  for (const { day, slot } of r.results) (taken[day] ||= []).push(slot);
  return taken;
}

async function getSlots(request, env, url) {
  const cfg = await shopConfig(request, env);
  const { from, to } = range(cfg);
  // Testers ask for ?mode=test; it only counts while test keys are set.
  const mode = url.searchParams.get("mode") === "test" && payMode(env) === "test" ? "test" : "live";
  return json({ from, to, taken: await takenSlots(env, from, to, mode) });
}

/** Problems with a requested day and slot, or "" if it can be booked (ignoring whether it is taken). */
function slotProblem(cfg, day, slot) {
  const c = cfg.consultation;
  const { from, to } = range(cfg);
  if (!DAY_RE.test(day) || day < from || day > to) return "That day can't be booked.";
  if (c.closedWeekdays.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) return "We are closed that day.";
  if (!c.slots.includes(slot)) return "That time isn't a consultation slot.";
  const startsAt = Date.parse(`${day}T00:00:00Z`) + slot * 60000 - IST;
  if (startsAt < Date.now() + c.minLeadMinutes * 60000)
    return "That slot is too soon to book. Please choose a later one.";
  return "";
}

function checkPerson(p) {
  const out = {
    name: str(p?.name, 80),
    phone: cleanPhone(p?.phone),
    email: str(p?.email, 120),
    dob: str(p?.dob, 10),
    tob: str(p?.tob, 5),
    pob: str(p?.pob, 100),
    notes: str(p?.notes, 400),
  };
  const errors = [];
  if (out.name.length < 2) errors.push("name");
  if (!phoneOk(out.phone)) errors.push("phone");
  if (!emailOk(out.email)) errors.push("email");
  if (!DAY_RE.test(out.dob) || out.dob < "1900-01-01" || out.dob > istDay()) errors.push("dob");
  if (out.tob && !/^([01]\d|2[0-3]):[0-5]\d$/.test(out.tob)) errors.push("tob");
  if (out.pob.length < 2) errors.push("pob");
  return { out, errors };
}

const newBookingNo = () => `CB-${istStamp()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

async function createBooking(request, env) {
  if (!enabled(env)) return json({ error: "Online booking is not switched on yet" }, 503);
  const body = await readJson(request, 4000);
  if (!body) return json({ error: "Bad request" }, 400);
  const cfg = await shopConfig(request, env);
  const day = str(body.day, 10);
  const slot = Math.round(Number(body.slot));
  const problem = slotProblem(cfg, day, slot);
  if (problem) return json({ error: problem, slotGone: true }, 400);
  const { out: p, errors } = checkPerson(body.customer);
  if (errors.length) return json({ error: "Please check the highlighted details", fields: errors }, 400);

  const mode = payMode(env);
  const taken = await takenSlots(env, day, day, mode);
  if ((taken[day] || []).includes(slot))
    return json({ error: "Sorry, that slot has just been booked. Please choose another.", slotGone: true }, 409);

  const amount = feeToday(cfg.consultation) * 100;
  let bookingNo = "";
  for (let i = 0; i < 4 && !bookingNo; i++) {
    const n = newBookingNo();
    const r = await env.DB.prepare(
      `INSERT OR IGNORE INTO bookings (booking_no, created_at, status, day, slot, amount, name, phone, email, dob, tob, pob, notes, from_ad, mode)
       VALUES (?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        n,
        new Date().toISOString(),
        day,
        slot,
        amount,
        p.name,
        p.phone,
        p.email,
        p.dob,
        p.tob,
        p.pob,
        p.notes,
        body.fromAd ? 1 : 0,
        mode,
      )
      .run();
    if (r.meta.changes === 1) bookingNo = n;
  }
  if (!bookingNo) return json({ error: "Please try again" }, 500);

  // Two people starting at the same moment: the earlier booking keeps the slot.
  const first = await env.DB.prepare(
    `SELECT booking_no FROM bookings WHERE day = ? AND slot = ? AND mode = ? AND (status = 'paid' OR (status = 'created' AND created_at > ?))
     ORDER BY id LIMIT 1`,
  )
    .bind(day, slot, mode, holdSince())
    .first("booking_no");
  if (first !== bookingNo) {
    await env.DB.prepare("UPDATE bookings SET status = 'failed' WHERE booking_no = ?").bind(bookingNo).run();
    return json({ error: "Sorry, that slot has just been booked. Please choose another.", slotGone: true }, 409);
  }

  const hh = `${String(Math.floor(slot / 60)).padStart(2, "0")}:${String(slot % 60).padStart(2, "0")}`;
  const rzpId = await razorpayOrder(env, amount, bookingNo, {
    booking_no: bookingNo,
    consultation: `${day} ${hh} IST`,
    phone: p.phone,
  });
  if (!rzpId) {
    await env.DB.prepare("UPDATE bookings SET status = 'failed' WHERE booking_no = ?").bind(bookingNo).run();
    return json({ error: "Payment could not be started. Please try again or book on WhatsApp." }, 502);
  }
  await env.DB.prepare("UPDATE bookings SET rzp_order_id = ? WHERE booking_no = ?").bind(rzpId, bookingNo).run();
  return json({
    bookingNo,
    razorpayOrderId: rzpId,
    amount,
    keyId: env.RAZORPAY_KEY_ID,
    prefill: { name: p.name, email: p.email, contact: `+91${p.phone}` },
  });
}

/** Marks a consultation booking paid; returns its booking number, or null if none has this Razorpay order id. */
export async function markBookingPaid(env, rzpOrderId, paymentId, viaWebhook = false) {
  await ensureBookings(env.DB);
  const now = new Date().toISOString();
  const first = await env.DB.prepare(
    "UPDATE bookings SET status = 'paid', rzp_payment_id = ?, paid_at = COALESCE(paid_at, ?) WHERE rzp_order_id = ? AND status <> 'paid'",
  )
    .bind(paymentId, now, rzpOrderId)
    .run();
  if (viaWebhook)
    await env.DB.prepare("UPDATE bookings SET webhook_at = COALESCE(webhook_at, ?) WHERE rzp_order_id = ?")
      .bind(now, rzpOrderId)
      .run();
  const b = await env.DB.prepare("SELECT * FROM bookings WHERE rzp_order_id = ?").bind(rzpOrderId).first();
  if (!b) return null;
  if (first.meta.changes === 1) await bookingAlert(env, b);
  return b.booking_no;
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const clock = (m) => {
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const slotText = (day, slot) => {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WD[d.getUTCDay()]}, ${d.getUTCDate()} ${MO[d.getUTCMonth()]} · ${clock(slot)} – ${clock(slot + 30)} IST`;
};

async function bookingAlert(env, b) {
  const subject = `${b.mode === "test" ? "[TEST] " : ""}New consultation ${slotText(b.day, b.slot)} · ${b.name}`;
  const text = [
    `A horoscope consultation has been booked and paid on the website.`,
    ``,
    `Slot: ${slotText(b.day, b.slot)}`,
    `Booking no.: ${b.booking_no}`,
    `Paid: ${rupees(b.amount)}`,
    ``,
    `Name: ${b.name}`,
    `WhatsApp: +91 ${b.phone}`,
    b.email ? `Email: ${b.email}` : null,
    `Date of birth: ${b.dob}`,
    `Time of birth: ${b.tob || "not known"}`,
    `Place of birth: ${b.pob}`,
    b.notes ? `Question: ${b.notes}` : null,
    `Razorpay payment id: ${b.rzp_payment_id}`,
    ``,
    `Send the call details on WhatsApp within 12 hours. All bookings: https://indonepalrudraksha.com/staff/`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  await notify(env, subject, text);
}

export async function markBookingFailed(env, rzpOrderId) {
  await ensureBookings(env.DB);
  await env.DB.prepare("UPDATE bookings SET status = 'failed' WHERE rzp_order_id = ? AND status <> 'paid'")
    .bind(rzpOrderId)
    .run();
}

const keyOk = staffKeyOk;

async function listConsultations(url, env) {
  if (!keyOk(env, url.searchParams.get("key"))) return json({ error: "Wrong key" }, 401);
  await ensureBookings(env.DB);
  const today = istDay();
  const since = addDays(today, -30);
  const [bookings, blocks] = await Promise.all([
    env.DB.prepare(
      `SELECT booking_no, created_at, status, day, slot, amount, name, phone, email, dob, tob, pob, notes, rzp_payment_id, paid_at, webhook_at, from_ad, mode, done_at
       FROM bookings WHERE day >= ? AND status <> 'failed' ORDER BY day, slot, id LIMIT 500`,
    )
      .bind(since)
      .all(),
    env.DB.prepare("SELECT day, slot, note FROM slot_blocks WHERE day >= ? ORDER BY day, slot").bind(today).all(),
  ]);
  return json({ today, bookings: bookings.results, blocks: blocks.results });
}

async function blockSlot(request, env) {
  const b = await readJson(request, 2000);
  if (!b) return json({ error: "Bad request" }, 400);
  if (!keyOk(env, b.key)) return json({ error: "Wrong key" }, 401);
  const day = str(b.day, 10);
  const slot = Math.round(Number(b.slot));
  const cfg = await shopConfig(request, env);
  if (!DAY_RE.test(day) || !cfg.consultation.slots.includes(slot)) return json({ error: "Bad day or slot" }, 400);
  await ensureBookings(env.DB);
  if (b.block) {
    await env.DB.prepare(
      "INSERT INTO slot_blocks (day, slot, note, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(day, slot) DO UPDATE SET note = excluded.note",
    )
      .bind(day, slot, str(b.note, 120) || "Booked offline", new Date().toISOString())
      .run();
  } else {
    await env.DB.prepare("DELETE FROM slot_blocks WHERE day = ? AND slot = ?").bind(day, slot).run();
  }
  return json({ ok: true });
}

/** Returns a Response for consultation routes, or null if the path isn't one of them. */
export async function consultRoutes(request, env, url) {
  const p = url.pathname;
  if (p === "/api/slots" && request.method === "GET") return getSlots(request, env, url);
  if (p === "/api/booking" && request.method === "POST") return createBooking(request, env);
  if (p === "/api/consultations" && request.method === "GET") return listConsultations(url, env);
  if (p === "/api/slots/block" && request.method === "POST") return blockSlot(request, env);
  return null;
}
