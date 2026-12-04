// Helpers shared by the bead checkout (checkout.js) and consultation booking (consult.js).

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
export const enabled = (env) => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
/** "test" while Razorpay test keys are set, else "live". Test orders and bookings are kept apart from live ones. */
export const payMode = (env) => (String(env.RAZORPAY_KEY_ID || "").startsWith("rzp_test_") ? "test" : "live");

export async function hmacHex(secret, message) {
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

/** Constant-time comparison of two strings. */
export function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const IST = 330 * 60000;
/** IST calendar date, YYYY-MM-DD. */
export const istDay = (d = new Date()) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
/** YYMMDD in IST, for order and booking numbers. */
export const istStamp = (d = new Date()) => istDay(d).slice(2).replaceAll("-", "");
/** Minutes since midnight, IST. */
export const istMinutes = (d = new Date()) => {
  const t = new Date(d.getTime() + IST);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};

/** Indian mobile: 10 digits starting 6–9, after removing spaces, dashes and a +91 / 91 / 0 prefix. */
export const cleanPhone = (v) =>
  str(v, 20)
    .replace(/[\s-]/g, "")
    .replace(/^(\+91|91|0)(?=\d{10}$)/, "");
export const phoneOk = (p) => /^[6-9]\d{9}$/.test(p);
export const emailOk = (e) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Delivery charges and consultation settings, built from src/data/site.ts (/shop-config.json). */
export async function shopConfig(request, env) {
  const r = await env.ASSETS.fetch(new URL("/shop-config.json", request.url));
  if (!r.ok) throw new Error("Shop settings missing");
  return r.json();
}

/** Creates a Razorpay order; returns its id, or null if Razorpay refused. */
export async function razorpayOrder(env, amount, receipt, notes) {
  const api = env.RAZORPAY_API || "https://api.razorpay.com";
  const rz = await fetch(`${api}/v1/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`),
    },
    body: JSON.stringify({ amount, currency: "INR", receipt, notes }),
  });
  const body = await rz.json().catch(() => ({}));
  return rz.ok && body.id ? body.id : null;
}

/** Reads a small JSON request body; null if it is too large or not JSON. */
export async function readJson(request, max = 8000) {
  const raw = await request.text();
  if (raw.length > max) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The owner's key (/stats/) or the staff key (/staff/). */
export const staffKeyOk = (env, key) =>
  (Boolean(env.STATS_KEY) && sameText(key || "", env.STATS_KEY)) ||
  (Boolean(env.STAFF_KEY) && sameText(key || "", env.STAFF_KEY));

// ---- Email alerts to the team ----
// Needs the MAILER binding in wrangler.jsonc (send_email, fixed destination info@…) and Email Routing switched on
// for indonepalrudraksha.com in Cloudflare, with info@indonepalrudrakshaorganisation.in verified as a destination.
// Without the binding nothing is sent; a failed send never stops an order or booking.
export const MAIL_TO = "info@indonepalrudrakshaorganisation.in";
const MAIL_FROM = "orders@indonepalrudraksha.com";

const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

export async function notify(env, subject, text) {
  if (!env.MAILER) return false;
  try {
    await env.MAILER.send({ to: MAIL_TO, from: MAIL_FROM, subject, text });
    return true;
  } catch (first) {
    // older runtime: raw MIME through EmailMessage
    try {
      const { EmailMessage } = await import("cloudflare:email");
      const raw = [
        `From: IndoNepal website <${MAIL_FROM}>`,
        `To: ${MAIL_TO}`,
        `Subject: =?UTF-8?B?${b64(subject)}?=`,
        `Message-ID: <${crypto.randomUUID()}@indonepalrudraksha.com>`,
        `Date: ${new Date().toUTCString()}`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        b64(text).replace(/.{76}/g, "$&\r\n"),
      ].join("\r\n");
      await env.MAILER.send(new EmailMessage(MAIL_FROM, MAIL_TO, raw));
      return true;
    } catch (second) {
      console.log("email alert failed", String(first), String(second));
      return false;
    }
  }
}

export const rupees = (paise) => `Rs ${(Number(paise) / 100).toLocaleString("en-IN")}`;
