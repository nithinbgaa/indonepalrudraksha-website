"use client";

// Horoscope consultation booking (design: the booking card in Main.dc.html).
// Slots taken by paid bookings, payments in progress and staff blocks come from /api/slots (worker/consult.js), so
// the "slots left" counts are real. The visitor picks a slot, enters their birth details and pays through Razorpay
// (UPI, card or net banking only). While online payment is off, the card falls back to booking on WhatsApp.
// Keep every count and claim on this card true: no invented scarcity (India's dark-pattern guidelines, ad policies).

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { consultation, site } from "@/data/site";
import { useMinute, writeLocal } from "@/lib/client-store";
import { loadRazorpay, useCheckout } from "@/lib/checkout";
import { trackConversion } from "@/lib/ads";
import { inr, whatsappLink } from "@/lib/format";
import { consultFeeOn, offerEndsLabel, offerOn } from "@/lib/pricing";
import {
  CONSULT_KEY,
  dayKey,
  dayInfo,
  dayName,
  istToday,
  nextOpenDay,
  refreshTaken,
  slotLabel,
  useTaken,
  weekDays,
  weekLabel,
  WD,
  MO,
  type ChosenSlot,
  type SlotInfo,
} from "@/lib/slots";
import { ChevronLeft, ChevronRight, WhatsAppIcon } from "@/components/ui/icons";

export function bookingMessage(chosen: ChosenSlot | null, paid: boolean) {
  return [
    paid ? "Namaste! I have paid for a horoscope consultation." : "Namaste! I'd like to book a horoscope consultation.",
    chosen?.bookingNo ? `Booking no.: ${chosen.bookingNo}` : "",
    chosen ? `${paid ? "Slot" : "Preferred slot"}: ${chosen.label}` : "",
    "",
    "My name:",
    "Date of birth:",
    "Time of birth:",
    "Place of birth:",
  ]
    .filter((x, i) => x !== "" || i > 2)
    .join("\n");
}

type Field = "name" | "phone" | "email" | "dob" | "tob" | "pob" | "notes";
const HELP: Partial<Record<Field, string>> = {
  name: "Enter your full name.",
  phone: "Enter a 10-digit Indian mobile number (WhatsApp).",
  email: "Enter a valid email address, or leave it empty.",
  dob: "Enter your date of birth.",
  tob: "Enter your time of birth, or tick “I don't know”.",
  pob: "Enter your place of birth (town or city).",
};

type Method = "upi" | "card" | "netbanking";
const METHODS: { id: Method; label: string; note: string; pay: string }[] = [
  { id: "upi", label: "UPI", note: "Google Pay, PhonePe, Paytm or any UPI app", pay: "by UPI" },
  { id: "card", label: "Debit or credit card", note: "Visa, Mastercard, RuPay and more", pay: "by card" },
  { id: "netbanking", label: "Net banking", note: "All major Indian banks", pay: "by net banking" },
];

const nav =
  "flex size-11 items-center justify-center rounded-full border border-edge bg-[rgba(5,12,20,0.5)] text-heading";
const inputCls =
  "min-h-12 w-full rounded-xl border bg-[rgba(5,12,20,0.6)] px-3 text-base text-heading outline-none focus-visible:border-chalk";

/** Price line: the regular fee crossed out next to the launch offer while it runs. */
function Price({ day, big = false }: { day: string; big?: boolean }) {
  const fee = consultFeeOn(day);
  const offer = offerOn(day);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      {offer && (
        <s
          className={`text-muted ${big ? "text-[18px]" : "text-[15px]"}`}
          aria-label={`Regular fee ${inr(consultation.regularFee)}`}
        >
          {inr(consultation.regularFee)}
        </s>
      )}
      <span className={`font-display text-saffron ${big ? "text-[30px] leading-none" : "text-[18px]"}`}>
        {inr(fee)}
      </span>
    </span>
  );
}

export function Booking() {
  const router = useRouter();
  const minute = useMinute(); // 0 during the server render; re-renders each minute so passed slots close
  const mounted = minute > 0;
  const taken = useTaken();
  const checkout = useCheckout();
  const online = checkout?.enabled === true;

  const [week, setWeek] = useState(0);
  const [selDay, setSelDay] = useState<string | null>(null);
  const [selSlot, setSelSlot] = useState<number | null>(null);
  const [step, setStep] = useState<"pick" | "details">("pick");
  const [f, setF] = useState<Record<Field, string>>({
    name: "",
    phone: "",
    email: "",
    dob: "",
    tob: "",
    pob: "",
    notes: "",
  });
  const [tobUnknown, setTobUnknown] = useState(false);
  const [method, setMethod] = useState<Method>("upi");
  const [bad, setBad] = useState<Field[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Before the page knows today's date (server render), assume the offer is on, as it is when the site is built.
  const todayKey = mounted ? dayKey(istToday()) : consultation.offerEnds;
  const fee = consultFeeOn(todayKey);
  const offer = offerOn(todayKey);

  const days = mounted ? weekDays(week, taken) : [];
  const firstOpen = days.find((d) => d.open > 0);
  const cur = days.find((d) => d.key === selDay) ?? firstOpen ?? null;
  const slotOk = cur && selSlot != null && cur.slots.some((s) => s.start === selSlot && s.open);
  const ready = !!(cur && slotOk);
  const chosen: ChosenSlot | null = ready
    ? { day: cur!.key, start: selSlot!, label: `${dayName(cur!.date)} · ${slotLabel(selSlot!)} IST` }
    : null;
  const maxW = consultation.weeksAhead;

  // Today's real availability, for the banner. Counts only once the taken slots have loaded.
  const today = mounted ? dayInfo(istToday(), taken) : null;
  const counted = mounted && taken !== null;
  const next = counted && today && today.open === 0 ? nextOpenDay(taken) : null;
  const left = today?.open ?? 0;
  const total = consultation.slots.length;

  const m = checkout?.methods;
  const methods = METHODS.filter((x) => (m ? m[x.id] : true));
  const pm = methods.find((x) => x.id === method) ?? methods[0];

  const set = (k: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setF((o) => ({ ...o, [k]: e.target.value }));
    setBad((b) => b.filter((x) => x !== k));
  };

  const toDetails = () => {
    if (!chosen) return;
    writeLocal(CONSULT_KEY, JSON.stringify(chosen));
    setError("");
    setStep("details");
  };

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !chosen) return;
    setError("");
    setBusy(true);
    let fromAd = false;
    try {
      fromAd = sessionStorage.getItem("inr-from-ad") === "1";
    } catch {}
    try {
      const r = await fetch("/api/booking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          day: chosen.day,
          slot: chosen.start,
          customer: { ...f, tob: tobUnknown ? "" : f.tob },
          fromAd,
        }),
      });
      const o = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (Array.isArray(o.fields)) setBad(o.fields);
        if (o.slotGone) {
          refreshTaken();
          setSelSlot(null);
          setStep("pick");
        }
        throw new Error(o.error || "Booking could not be started. Please try again.");
      }
      if (!(await loadRazorpay()) || !window.Razorpay)
        throw new Error("Razorpay could not load. Check your connection.");

      const rzp = new window.Razorpay({
        key: o.keyId,
        order_id: o.razorpayOrderId,
        amount: o.amount,
        currency: "INR",
        name: site.name,
        description: `Consultation ${chosen.label}`,
        prefill: pm ? { ...o.prefill, method: pm.id } : o.prefill,
        notes: { booking_no: o.bookingNo },
        theme: { color: "#e39a4c" },
        // UPI, cards and net banking only: no EMI, wallets or pay-later for consultations.
        config: {
          display: {
            blocks: {
              pay: {
                name: "Pay for your consultation",
                instruments: (pm ? [pm, ...methods.filter((x) => x.id !== pm.id)] : methods).map((x) => ({
                  method: x.id,
                })),
              },
            },
            sequence: ["block.pay"],
            hide: [{ method: "emi" }, { method: "cardless_emi" }, { method: "paylater" }, { method: "wallet" }],
            preferences: { show_default_blocks: false },
          },
        },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (resp: Record<string, string>) => {
          const check = await fetch("/api/order/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(resp),
          })
            .then((x) => x.json())
            .catch(() => ({ ok: false }));
          writeLocal(CONSULT_KEY, JSON.stringify({ ...chosen, bookingNo: o.bookingNo, amount: o.amount / 100 }));
          trackConversion("consultPaid", { transaction_id: o.bookingNo, value: o.amount / 100, currency: "INR" });
          refreshTaken();
          router.push(`/consultation/thank-you/?no=${encodeURIComponent(o.bookingNo)}${check.ok ? "&paid=1" : ""}`);
        },
      });
      rzp.on("payment.failed", (resp) => {
        setError(resp.error?.description || "The payment didn't go through. You can try again.");
        setBusy(false);
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  const slotButton = (s: SlotInfo) => {
    const sel = s.start === selSlot && cur?.key === (selDay ?? cur?.key);
    const lbl = slotLabel(s.start);
    return (
      <button
        key={s.start}
        type="button"
        disabled={!s.open}
        aria-pressed={sel}
        aria-label={lbl + (s.booked ? ", booked" : s.open ? "" : ", not available")}
        onClick={() => {
          setSelDay(cur!.key);
          setSelSlot(s.start);
        }}
        className={`flex min-h-[46px] items-center justify-between gap-2 rounded-full border px-4 text-base disabled:opacity-55 ${
          sel
            ? "border-chalk bg-[rgba(95,168,218,0.3)] text-white"
            : "border-[rgba(142,195,224,0.35)] bg-transparent text-body"
        } ${s.open ? "hover:border-chalk" : "text-dim"}`}
      >
        <span className={s.booked ? "line-through" : ""}>{lbl}</span>
        {s.booked && <span className="text-[12px] tracking-[0.12em] text-saffron uppercase no-underline">Booked</span>}
      </button>
    );
  };

  const field = (k: Field, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5 text-[14px] text-muted">
      {label}
      <input
        value={f[k]}
        onChange={set(k)}
        aria-invalid={bad.includes(k) || undefined}
        className={`${inputCls} ${bad.includes(k) ? "border-delete" : "border-edge"}`}
        {...props}
      />
      {bad.includes(k) && <span className="text-[13px] text-delete">{HELP[k]}</span>}
    </label>
  );

  // Banner heading from today's real availability.
  let headline = `Only ${total} consultations a day`;
  let sub = `${site.founder.name} takes only ${total} one-to-one consultations a day. Choose your slot below.`;
  if (counted && today) {
    if (today.closed) {
      headline = "No consultations today";
      sub = next ? `Next available: ${dayName(next.date)}, ${next.open} of ${total} slots open. Book now.` : sub;
    } else if (left === 0) {
      headline = "Today is fully booked";
      sub = next
        ? `Next available: ${dayName(next.date)}, only ${next.open} of ${total} slots left. Book yours now.`
        : "All slots in the coming weeks are booked. Message us on WhatsApp for the next opening.";
    } else {
      headline = left <= 3 ? `Only ${left} of ${total} slots left today` : `${left} of ${total} slots left today`;
      sub = `${site.founder.name} takes only ${total} one-to-one consultations a day, and slots are booked in real time. Book yours now.`;
    }
  }

  return (
    <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-6 rounded-[22px] border border-[rgba(142,195,224,0.3)] bg-[rgba(5,12,20,0.62)] p-5 shadow-[0_0_60px_rgba(95,168,218,0.12)] sm:p-7">
      <div
        className="relative -mx-5 -mt-5 overflow-hidden rounded-t-[22px] border-b border-[rgba(227,154,76,0.35)] px-5 pt-6 pb-5 sm:-mx-7 sm:-mt-7 sm:px-7"
        style={{
          background:
            "radial-gradient(ellipse 70% 120% at 0% 0%, rgba(227,154,76,0.22) 0%, rgba(227,154,76,0) 60%), radial-gradient(ellipse 60% 100% at 100% 100%, rgba(95,168,218,0.18) 0%, rgba(95,168,218,0) 70%)",
        }}
      >
        {offer && (
          <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-[rgba(227,154,76,0.6)] bg-[rgba(227,154,76,0.14)] px-3 py-1 text-[13px] tracking-[0.08em] text-saffron">
            Launch offer · until {offerEndsLabel()}
          </span>
        )}
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="relative flex size-[84px] flex-none flex-col items-center justify-center rounded-full border border-[rgba(227,154,76,0.7)] bg-[rgba(5,12,20,0.55)] shadow-[0_0_32px_rgba(227,154,76,0.35)] sm:size-[96px]">
            <span className="font-display text-[46px] leading-none text-saffron [text-shadow:0_0_18px_rgba(227,154,76,0.6)] sm:text-[54px]">
              {counted && today && !today.closed ? left : total}
            </span>
            {counted && today && !today.closed && (
              <span className="text-[11px] tracking-[0.12em] text-chalk uppercase">left</span>
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[12px] tracking-[0.28em] text-saffron uppercase">
              {counted ? "Live availability" : "One to one"}
            </span>
            <span className="glow-heading font-display text-[25px] leading-[1.1] text-heading sm:text-[30px]">
              {headline}
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2 text-[15px] text-chalk">
              <Price day={todayKey} />
              <span className="whitespace-nowrap">{consultation.durationMinutes} min · one to one</span>
            </span>
          </div>
        </div>

        <div
          className="mt-5 flex gap-1.5"
          role="img"
          aria-label={counted && today ? `${left} of ${total} of today's slots still open` : `${total} slots a day`}
        >
          {(counted && today ? today.slots : consultation.slots.map(() => ({ open: true }))).map((s, k) => (
            <span
              key={k}
              className={`h-1.5 flex-1 rounded-full ${
                s.open ? "bg-saffron shadow-[0_0_8px_rgba(227,154,76,0.6)]" : "bg-[rgba(142,195,224,0.18)]"
              }`}
            />
          ))}
        </div>

        <p className="mt-4 mb-0 text-[15px] leading-relaxed text-body">{sub}</p>
      </div>

      {step === "pick" && (
        <>
          {error && (
            <p role="alert" className="m-0 text-delete">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] tracking-[0.2em] text-line uppercase">
                {mounted && days[0] ? weekLabel(days[0].date) : "This week"}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label="Previous week"
                  disabled={week === 0}
                  onClick={() => {
                    setWeek(week - 1);
                    setSelDay(null);
                    setSelSlot(null);
                  }}
                  className={`${nav} disabled:opacity-35`}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  disabled={week >= maxW}
                  onClick={() => {
                    setWeek(week + 1);
                    setSelDay(null);
                    setSelSlot(null);
                  }}
                  className={`${nav} disabled:opacity-35`}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(64px,1fr))] gap-2">
              {(mounted ? days : Array.from({ length: 7 }, () => null)).map((d, i) => {
                if (!d)
                  return (
                    <div
                      key={i}
                      className="min-h-[84px] rounded-[14px] border border-[rgba(142,195,224,0.3)] bg-[rgba(11,26,41,0.6)]"
                    />
                  );
                const sel = cur?.key === d.key;
                const can = d.open > 0;
                const full = !d.past && !d.closed && !can && d.slots.some((s) => s.booked);
                const note = d.past
                  ? "—"
                  : d.closed
                    ? "Closed"
                    : full
                      ? "Full"
                      : can
                        ? counted
                          ? `${d.open} left`
                          : "Open"
                        : "—";
                const low = counted && can && d.open <= 3;
                return (
                  <button
                    key={d.key}
                    type="button"
                    disabled={!can}
                    aria-pressed={sel}
                    aria-label={`${WD[d.date.getUTCDay()]} ${d.date.getUTCDate()} ${MO[d.date.getUTCMonth()]}, ${
                      can
                        ? counted
                          ? `${d.open} slots left`
                          : "open"
                        : d.closed
                          ? "closed"
                          : full
                            ? "fully booked"
                            : "not available"
                    }`}
                    onClick={() => {
                      setSelDay(d.key);
                      setSelSlot(null);
                    }}
                    className={`flex min-h-[84px] flex-col items-center justify-center gap-0.5 rounded-[14px] border px-1 py-2 disabled:opacity-45 ${
                      sel
                        ? "border-chalk bg-[rgba(95,168,218,0.28)] text-white"
                        : "border-[rgba(142,195,224,0.3)] bg-[rgba(11,26,41,0.6)] text-body"
                    } ${can && !sel ? "hover:border-chalk" : ""}`}
                  >
                    <span className="text-xs tracking-[0.12em] uppercase">{WD[d.date.getUTCDay()]}</span>
                    <span className="font-display text-[22px] leading-[1.1]">{d.date.getUTCDate()}</span>
                    <span
                      className={`text-xs ${
                        low ? "font-semibold text-saffron" : can ? (sel ? "text-heading" : "text-line") : "text-dim"
                      }`}
                    >
                      {note}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-3.5">
            <span className="text-[13px] tracking-[0.2em] text-line uppercase">
              {cur ? `${online ? "Slots" : "Preferred slot"} on ${dayName(cur.date)}` : "Slots"}
            </span>
            {cur ? (
              <div className="flex flex-wrap gap-x-5 gap-y-4">
                <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-2">
                  <span className="text-[13px] text-muted">Morning</span>
                  {cur.slots.slice(0, 5).map(slotButton)}
                </div>
                <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-2">
                  <span className="text-[13px] text-muted">Afternoon</span>
                  {cur.slots.slice(5).map(slotButton)}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <span className="text-[15px] text-muted">
                  {mounted ? "No slots left this week. Try the next week." : "Loading slots…"}
                </span>
                {!mounted && (
                  // Shown by CSS after 5 seconds, so a visitor is never stuck if the slots can't load.
                  <a
                    href={whatsappLink(bookingMessage(null, false))}
                    data-conversion="consultRequest"
                    target="_blank"
                    rel="noopener"
                    className="reveal-late flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-saffron px-6 text-[17px] font-semibold text-on-saffron no-underline hover:text-on-saffron"
                  >
                    <WhatsAppIcon size={20} />
                    Book on WhatsApp instead
                  </a>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toDetails}
            disabled={!ready}
            className="sticky bottom-[max(12px,env(safe-area-inset-bottom))] z-10 min-h-[52px] rounded-full border-0 bg-saffron text-[17px] font-semibold text-on-saffron shadow-[0_8px_28px_rgba(0,0,0,0.55)] disabled:bg-[#7a5634] disabled:text-[rgba(26,14,5,0.8)]"
          >
            {ready ? `Book now · ${slotLabel(selSlot!)}` : "Choose a slot"}
          </button>
        </>
      )}

      {step === "details" && chosen && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-display text-xl text-heading">{chosen.label}</span>
            <button
              type="button"
              onClick={() => setStep("pick")}
              className="min-h-11 rounded-full border border-edge bg-transparent px-4 text-[15px] text-chalk"
            >
              Change time
            </button>
          </div>

          {online ? (
            <form onSubmit={pay} noValidate className="flex flex-col gap-4">
              {checkout?.test && (
                <p className="m-0 rounded-xl border border-saffron px-3 py-2 text-[14px] text-saffron">
                  Test mode: Razorpay test keys are in use, so no real money moves.
                </p>
              )}
              {field("name", "Full name", { autoComplete: "name" })}
              {field("phone", "WhatsApp number", { autoComplete: "tel-national", inputMode: "numeric", maxLength: 14 })}
              {field("email", "Email (for your receipt, optional)", {
                autoComplete: "email",
                type: "email",
                inputMode: "email",
              })}
              <div className="grid gap-4 sm:grid-cols-2">
                {field("dob", "Date of birth", { type: "date", max: todayKey })}
                <div className="flex flex-col gap-1.5">
                  {field("tob", "Time of birth", { type: "time", disabled: tobUnknown })}
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] text-body">
                    <input
                      type="checkbox"
                      checked={tobUnknown}
                      onChange={(e) => {
                        setTobUnknown(e.target.checked);
                        setBad((b) => b.filter((x) => x !== "tob"));
                      }}
                      className="size-5 flex-none accent-saffron"
                    />
                    I don&apos;t know my birth time
                  </label>
                </div>
              </div>
              {field("pob", "Place of birth (town or city)", { autoComplete: "off" })}
              <label className="flex flex-col gap-1.5 text-[14px] text-muted">
                Anything you&apos;d like to ask (optional)
                <textarea
                  value={f.notes}
                  onChange={set("notes")}
                  rows={2}
                  maxLength={400}
                  className={`${inputCls} border-edge py-2`}
                />
              </label>

              {methods.length > 0 && (
                <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
                  <legend className="mb-2 p-0 font-display text-[20px] text-heading">Payment method</legend>
                  {methods.map((x) => (
                    <label
                      key={x.id}
                      className={`flex min-h-[60px] cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 ${
                        pm?.id === x.id ? "border-saffron bg-[rgba(5,12,20,0.6)]" : "border-edge"
                      }`}
                    >
                      <input
                        type="radio"
                        name="consult-method"
                        value={x.id}
                        checked={pm?.id === x.id}
                        onChange={() => setMethod(x.id)}
                        className="size-5 flex-none accent-saffron"
                      />
                      <span className="flex flex-col">
                        <span className="text-[16px] text-heading">{x.label}</span>
                        <span className="text-[13px] text-muted">{x.note}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-body">Consultation fee</span>
                <Price day={todayKey} big />
              </div>
              {offer && (
                <span className="-mt-2 text-[13px] text-muted">
                  Launch offer for bookings made until {offerEndsLabel()}. Regular fee {inr(consultation.regularFee)}.
                </span>
              )}

              {error && (
                <p role="alert" className="m-0 text-delete">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="sticky bottom-[max(12px,env(safe-area-inset-bottom))] z-10 min-h-[54px] rounded-full border-0 bg-saffron text-[17px] font-semibold text-on-saffron shadow-[0_8px_28px_rgba(0,0,0,0.55)] disabled:opacity-60"
              >
                {busy ? "Opening secure payment…" : `Book now · Pay ${inr(fee)}${pm ? ` ${pm.pay}` : ""}`}
              </button>
              <p className="m-0 text-[13px] leading-normal text-muted">
                Paid securely through Razorpay. Your slot is reserved for you as soon as the payment goes through, and
                we send the call details on WhatsApp within {consultation.confirmWithinHours} hours. See our{" "}
                <Link href="/cancellation-and-refunds/">cancellation and refund policy</Link>.
              </p>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="m-0 text-body">
                Send us your preferred slot on WhatsApp with your date, time and place of birth. We confirm the slot and
                share our payment details to pay {inr(fee)} by UPI or bank transfer.
              </p>
              <a
                href={whatsappLink(bookingMessage(chosen, false))}
                data-conversion="consultRequest"
                target="_blank"
                rel="noopener"
                className="flex min-h-[52px] items-center justify-center gap-2.5 rounded-full bg-saffron text-[17px] font-semibold text-on-saffron no-underline hover:text-on-saffron"
              >
                <WhatsAppIcon size={20} />
                Book on WhatsApp
              </a>
            </div>
          )}
          <p className="m-0 text-center text-sm text-muted">
            Your birth details are used only for your reading. See our{" "}
            <Link href="/privacy/" className="text-line">
              privacy policy
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
