"use client";

// The team's page: paid orders to ship and paid consultations to hold (worker/staff.js), plus slot blocking.
// The password is the STAFF_KEY secret in Cloudflare; it is remembered on this device until "Sign out".

import { useCallback, useEffect, useState } from "react";
import { site } from "@/data/site";
import { inr } from "@/lib/format";
import { dayName, slotLabel } from "@/lib/slots";
import { Consultations } from "@/components/staff/consultations";
import { PhoneIcon, WhatsAppIcon } from "@/components/ui/icons";

type Row = Record<string, string | number | null>;
type Data = { today: string; orders: Row[]; bookings: Row[] };

const KEY_STORE = "inr-staff-key";
const card = "rounded-[18px] border border-[rgba(142,195,224,0.26)] bg-card p-4 sm:p-5";
const pill =
  "flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[15px] no-underline! whitespace-nowrap";
const SIZE: Record<string, string> = { normal: "Normal", collector: "Collector" };

const ist = (iso: unknown) =>
  iso
    ? new Date(String(iso)).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
const dayLabel = (key: unknown) => dayName(new Date(`${key}T00:00:00Z`));
const wa = (phone: unknown, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

function Contact({ r, text }: { r: Row; text: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <a href={`tel:+91${r.phone}`} className={`${pill} border border-chalk text-heading hover:text-heading`}>
        <PhoneIcon size={16} />
        +91 {r.phone}
      </a>
      <a
        href={wa(r.phone, text)}
        target="_blank"
        rel="noopener"
        data-conversion="none"
        className={`${pill} bg-saffron font-semibold text-on-saffron hover:text-on-saffron`}
      >
        <WhatsAppIcon size={16} />
        WhatsApp
      </a>
    </div>
  );
}

function Test({ r }: { r: Row }) {
  return r.mode === "test" ? (
    <span className="rounded-full border border-saffron px-2 text-[12px] text-saffron">TEST</span>
  ) : null;
}

function OrderCard({ o, k, reload }: { o: Row; k: string; reload: () => void }) {
  const [tracking, setTracking] = useState(String(o.tracking || ""));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  let items: { title: string; size: string; qty: number; price: number }[] = [];
  try {
    items = JSON.parse(String(o.items));
  } catch {}
  const shipped = Boolean(o.shipped_at);

  const mark = async (on: boolean) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/staff/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: k, orderNo: o.order_no, shipped: on, tracking }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`${card} flex flex-col gap-3 ${shipped ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-[20px] text-heading">
          {o.order_no} <Test r={o} />
        </span>
        <span className="text-[14px] text-muted">Paid {ist(o.paid_at)}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-body">
        {items.map((i, n) => (
          <li key={n}>
            {i.title} · {SIZE[i.size] ?? i.size} × {i.qty}
          </li>
        ))}
      </ul>
      <span className="text-heading">
        {inr(Number(o.amount) / 100)}{" "}
        <span className="text-[14px] text-muted">incl. {inr(Number(o.shipping) / 100)} delivery</span>
      </span>
      <div className="text-body">
        <strong className="font-normal text-heading">{o.name}</strong>
        <br />
        {o.address} – {o.pin}
        {o.email ? (
          <>
            <br />
            {o.email}
          </>
        ) : null}
        {o.gstin ? (
          <>
            <br />
            GST invoice for GSTIN {o.gstin}
          </>
        ) : null}
      </div>
      <Contact
        r={o}
        text={
          shipped
            ? `Namaste ${o.name}! Your ${site.name} order ${o.order_no} has been shipped.${o.tracking ? ` Tracking: ${o.tracking}` : ""}`
            : `Namaste ${o.name}! Thank you for your ${site.name} order ${o.order_no}. We will dispatch it within 2 working days.`
        }
      />
      {shipped ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[15px] text-heading">
            ✓ Shipped {ist(o.shipped_at)}
            {o.tracking ? ` · ${o.tracking}` : ""}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void mark(false)}
            className={`${pill} border border-edge bg-transparent text-muted`}
          >
            Undo
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1.5 text-[14px] text-muted">
            Courier and tracking no. (optional)
            <input
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              maxLength={120}
              className="min-h-12 rounded-xl border border-edge bg-ground px-3 text-base text-heading"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void mark(true)}
            className={`${pill} min-h-12 border-0 bg-saffron font-semibold text-on-saffron disabled:opacity-60`}
          >
            {busy ? "Saving…" : "Mark shipped"}
          </button>
        </div>
      )}
      {err && <p className="m-0 text-delete">{err}</p>}
    </li>
  );
}

function BookingCard({ b, k, reload, past }: { b: Row; k: string; reload: () => void; past: boolean }) {
  const [busy, setBusy] = useState(false);
  const done = Boolean(b.done_at);
  const mark = async (on: boolean) => {
    setBusy(true);
    try {
      await fetch("/api/staff/booking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: k, bookingNo: b.booking_no, done: on }),
      });
      reload();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={`${card} flex flex-col gap-3 ${done || past ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-[20px] text-heading">
          {slotLabel(Number(b.slot))} <Test r={b} />
        </span>
        <span className="text-[14px] text-muted">
          {b.booking_no} · {inr(Number(b.amount) / 100)}
        </span>
      </div>
      <div className="text-body">
        <strong className="font-normal text-heading">{b.name}</strong>
        <br />
        Born {b.dob}, {b.tob || "time not known"}, {b.pob}
        {b.email ? (
          <>
            <br />
            {b.email}
          </>
        ) : null}
        {b.notes ? (
          <>
            <br />
            <span className="text-muted">Question:</span> {b.notes}
          </>
        ) : null}
      </div>
      <Contact
        r={b}
        text={`Namaste ${b.name}! Your horoscope consultation with ${site.founder.name} is confirmed for ${dayLabel(b.day)}, ${slotLabel(Number(b.slot))} IST (booking ${b.booking_no}).`}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[15px] text-heading">{done ? `✓ Done ${ist(b.done_at)}` : ""}</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void mark(!done)}
          className={`${pill} ${done ? "border border-edge bg-transparent text-muted" : "border border-chalk bg-transparent text-heading"}`}
        >
          {done ? "Undo" : "Mark done"}
        </button>
      </div>
    </li>
  );
}

function TestEmail({ k }: { k: string }) {
  const [msg, setMsg] = useState("");
  const send = async () => {
    setMsg("Sending…");
    const r = await fetch("/api/staff/test-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: k }),
    }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setMsg(r?.ok ? `Sent to ${j.to}. Check that inbox (and spam).` : j?.error || "Could not send");
  };
  return (
    <section className={`${card} flex flex-col items-start gap-2`}>
      <h2 className="m-0 font-display text-[20px] font-normal text-heading">Email alerts</h2>
      <p className="m-0 text-[15px] text-muted">Every paid order and consultation is also emailed to the team inbox.</p>
      <button
        type="button"
        onClick={() => void send()}
        className={`${pill} border border-chalk bg-transparent text-heading`}
      >
        Send a test email
      </button>
      {msg && <p className="m-0 text-[15px] text-body">{msg}</p>}
    </section>
  );
}

export function StaffView() {
  const [key, setKey] = useState("");
  const [input, setInput] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [showShipped, setShowShipped] = useState(false);

  const load = useCallback(async (k: string) => {
    if (!k) return;
    try {
      const r = await fetch(`/api/staff?key=${encodeURIComponent(k)}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      setData(j);
      setKey(k);
      setError("");
      setNonce((n) => n + 1);
      try {
        localStorage.setItem(KEY_STORE, k);
      } catch {}
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load");
    }
  }, []);

  // remembered password, then refresh every minute while the page is open
  useEffect(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(KEY_STORE) || "";
    } catch {}
    const t = saved ? setTimeout(() => void load(saved), 0) : undefined;
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (!key) return;
    const i = setInterval(() => {
      if (document.visibilityState === "visible") void load(key);
    }, 60000);
    return () => clearInterval(i);
  }, [key, load]);

  if (!data) {
    return (
      <form
        className={`${card} flex flex-col gap-3`}
        onSubmit={(e) => {
          e.preventDefault();
          void load(input);
        }}
      >
        <label className="flex flex-col gap-1.5 text-[14px] text-muted">
          Staff password
          <input
            type="password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoComplete="current-password"
            className="min-h-12 rounded-xl border border-edge bg-ground px-3 text-base text-heading"
          />
        </label>
        <button
          type="submit"
          disabled={!input}
          className="min-h-12 rounded-full border-0 bg-saffron text-base font-semibold text-on-saffron disabled:opacity-60"
        >
          Open
        </button>
        {error && <p className="m-0 text-delete">{error}</p>}
      </form>
    );
  }

  const reload = () => void load(key);
  const toShip = data.orders.filter((o) => !o.shipped_at);
  const shipped = data.orders.filter((o) => o.shipped_at);
  const upcoming = data.bookings.filter((b) => String(b.day) >= data.today);
  const earlier = data.bookings.filter((b) => String(b.day) < data.today && !b.done_at);
  const byDay = new Map<string, Row[]>();
  for (const b of upcoming) byDay.set(String(b.day), [...(byDay.get(String(b.day)) ?? []), b]);
  const todayCount = byDay.get(data.today)?.length ?? 0;

  return (
    <div className="flex flex-col gap-8">
      <nav className="flex flex-wrap gap-2 text-[15px]">
        <a href="#ship" className={`${pill} border border-edge text-heading`}>
          To ship · {toShip.length}
        </a>
        <a href="#consultations" className={`${pill} border border-edge text-heading`}>
          Consultations today · {todayCount}
        </a>
        <a href="#slots" className={`${pill} border border-edge text-heading`}>
          Block a slot
        </a>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.removeItem(KEY_STORE);
            } catch {}
            setData(null);
            setKey("");
            setInput("");
          }}
          className={`${pill} border-0 bg-transparent text-muted`}
        >
          Sign out
        </button>
      </nav>
      {error && <p className="m-0 text-delete">{error}</p>}

      <section id="ship" className="flex scroll-mt-24 flex-col gap-3">
        <h2 className="m-0 font-display text-[26px] font-normal text-heading">Orders to ship</h2>
        {toShip.length === 0 ? (
          <p className="m-0 text-muted">
            Nothing to ship. New paid orders appear here (the page refreshes every minute).
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {toShip.map((o) => (
              <OrderCard key={String(o.order_no)} o={o} k={key} reload={reload} />
            ))}
          </ul>
        )}
        {shipped.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowShipped(!showShipped)}
              className={`${pill} self-start border border-edge bg-transparent text-muted`}
            >
              {showShipped ? "Hide" : "Show"} shipped orders ({shipped.length})
            </button>
            {showShipped && (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {shipped.map((o) => (
                  <OrderCard key={String(o.order_no)} o={o} k={key} reload={reload} />
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section id="consultations" className="flex scroll-mt-24 flex-col gap-3">
        <h2 className="m-0 font-display text-[26px] font-normal text-heading">Consultations</h2>
        {upcoming.length === 0 && earlier.length === 0 ? (
          <p className="m-0 text-muted">No paid consultations coming up.</p>
        ) : null}
        {[...byDay.entries()].map(([day, rows]) => (
          <div key={day} className="flex flex-col gap-3">
            <h3 className="m-0 text-[15px] tracking-[0.18em] text-saffron uppercase">
              {day === data.today ? `Today · ${dayLabel(day)}` : dayLabel(day)}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {rows.map((b) => (
                <BookingCard key={String(b.booking_no)} b={b} k={key} reload={reload} past={false} />
              ))}
            </ul>
          </div>
        ))}
        {earlier.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="m-0 text-[15px] tracking-[0.18em] text-muted uppercase">Earlier, not marked done</h3>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {earlier.map((b) => (
                <BookingCard key={String(b.booking_no)} b={b} k={key} reload={reload} past />
              ))}
            </ul>
          </div>
        )}
      </section>

      <Consultations k={key} nonce={nonce} slotsOnly />

      <TestEmail k={key} />
    </div>
  );
}
