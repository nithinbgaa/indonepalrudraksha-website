"use client";

// Consultation bookings and slot blocking for the private /stats/ page (worker/consult.js).
// Blocking a slot takes it off the website, e.g. when someone books by phone or WhatsApp.

import { useEffect, useState } from "react";
import { consultation } from "@/data/site";
import { inr } from "@/lib/format";
import { addDays, dayKey, dayName, istToday, slotLabel } from "@/lib/slots";

type Row = Record<string, string | number | null>;
type Data = { today: string; bookings: Row[]; blocks: { day: string; slot: number; note: string }[] };

const th = "border-b border-hairline px-3 py-2 text-left text-[13px] font-normal tracking-[0.1em] text-muted uppercase";
const td = "border-b border-hairline px-3 py-2 text-[15px] text-body align-top";
const card = "rounded-[18px] border border-[rgba(142,195,224,0.26)] bg-card p-4 sm:p-5";
const STATUS: Record<string, string> = { paid: "Paid", created: "Not paid" };

const dayLabel = (key: string) => dayName(new Date(`${key}T00:00:00Z`));

/** Consultation list and slot blocking (/stats/); with slotsOnly, just the slot blocking (/staff/). */
export function Consultations({
  k,
  nonce,
  slotsOnly = false,
  forDay,
}: {
  k: string;
  nonce: number;
  slotsOnly?: boolean;
  forDay?: string; // set by /staff/'s date picker; hides this section's own day list
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [day, setDay] = useState("");
  const [note, setNote] = useState("Booked on WhatsApp");
  const [busy, setBusy] = useState("");

  const load = async () => {
    try {
      const r = await fetch(`/api/consultations?key=${encodeURIComponent(k)}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      setData(j);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load consultations");
    }
  };

  useEffect(() => {
    if (!k) return;
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, nonce]);

  const block = async (d: string, slot: number, on: boolean) => {
    setBusy(`${d}:${slot}`);
    try {
      const r = await fetch("/api/slots/block", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: k, day: d, slot, block: on, note }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change the slot");
    } finally {
      setBusy("");
    }
  };

  if (error && !data) return <p className="m-0 text-delete">{error}</p>;
  if (!data) return null;

  const today = data.today || dayKey(istToday());
  const choices = Array.from({ length: (consultation.weeksAhead + 1) * 7 }, (_, i) => dayKey(addDays(istToday(), i)));
  const cur = forDay || day || today;
  const past = cur < today;
  const upcoming = data.bookings.filter((b) => String(b.day) >= today);
  const paidUpcoming = upcoming.filter((b) => b.status === "paid" && b.mode !== "test");
  const paidAll = data.bookings.filter((b) => b.status === "paid" && b.mode !== "test");

  return (
    <>
      {!slotsOnly && (
        <section className={card}>
          <h2 className="m-0 mb-1 font-display text-[22px] font-normal text-heading">Consultations</h2>
          <p className="m-0 mb-3 text-[15px] text-muted">
            {paidUpcoming.length} paid and upcoming (test bookings not counted) · {paidAll.length} paid in the last 30
            days · {inr(paidAll.reduce((s, b) => s + Number(b.amount) / 100, 0))}. &ldquo;Not paid&rdquo; means the
            payment wasn&apos;t finished; the slot is free again after 15 minutes.
          </p>
          {data.bookings.length === 0 ? (
            <p className="m-0 text-muted">No consultations booked online yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    {[
                      "Slot (IST)",
                      "Status",
                      "Customer",
                      "Birth details",
                      "Question",
                      "Paid",
                      "Booking no.",
                      "Payment id",
                      "Razorpay notice",
                    ].map((h) => (
                      <th key={h} className={th}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.bookings.map((b) => (
                    <tr key={String(b.booking_no)} className={String(b.day) < today ? "opacity-60" : ""}>
                      <td className={`${td} whitespace-nowrap text-heading`}>
                        {dayLabel(String(b.day))}
                        <br />
                        {slotLabel(Number(b.slot))}
                      </td>
                      <td className={`${td} ${b.status === "paid" ? "text-heading" : "text-muted"}`}>
                        {STATUS[String(b.status)] ?? b.status}
                        {b.mode === "test" && <span className="block text-[12px] text-saffron">Test</span>}
                      </td>
                      <td className={`${td} min-w-[150px]`}>
                        {b.name}
                        <br />
                        <a href={`tel:+91${b.phone}`} className="text-chalk">
                          {b.phone}
                        </a>
                        {b.email ? (
                          <>
                            <br />
                            {b.email}
                          </>
                        ) : null}
                      </td>
                      <td className={`${td} min-w-[170px]`}>
                        {b.dob}, {b.tob || "time not known"}
                        <br />
                        {b.pob}
                      </td>
                      <td className={`${td} min-w-[160px]`}>{b.notes || "—"}</td>
                      <td className={`${td} whitespace-nowrap`}>{inr(Number(b.amount) / 100)}</td>
                      <td className={`${td} whitespace-nowrap`}>{b.booking_no}</td>
                      <td className={`${td} whitespace-nowrap`}>{b.rzp_payment_id || "—"}</td>
                      <td className={`${td} whitespace-nowrap`}>{b.webhook_at ? "✓ received" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className={card} id="slots">
        <h2 className="m-0 mb-1 font-display text-[22px] font-normal text-heading">Block a slot</h2>
        <p className="m-0 mb-4 text-[15px] text-muted">
          When someone books by phone or WhatsApp, block their slot here so the website stops offering it. Blocked slots
          count as booked on the website.
        </p>
        {forDay && <p className="m-0 mb-3 text-heading">{dayLabel(cur)}</p>}
        {past ? (
          <p className="m-0 text-muted">This day has passed, so there is nothing to block.</p>
        ) : (
          <>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              {!forDay && (
                <label className="flex flex-col gap-1.5 text-[14px] text-muted">
                  Day
                  <select
                    value={cur}
                    onChange={(e) => setDay(e.target.value)}
                    className="min-h-12 rounded-xl border border-edge bg-ground px-3 text-base text-heading"
                  >
                    {choices.map((d) => (
                      <option key={d} value={d}>
                        {dayLabel(d)}
                        {d === today ? " (today)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-1 flex-col gap-1.5 text-[14px] text-muted">
                Note for a new block
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={120}
                  className="min-h-12 rounded-xl border border-edge bg-ground px-3 text-base text-heading"
                />
              </label>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {consultation.slots.map((slot) => {
                const paid = data.bookings.find(
                  (b) => b.day === cur && Number(b.slot) === slot && b.status === "paid" && b.mode !== "test",
                );
                const blocked = data.blocks.find((b) => b.day === cur && b.slot === slot);
                const id = `${cur}:${slot}`;
                return (
                  <li
                    key={slot}
                    className="flex flex-col gap-2 rounded-xl border border-hairline px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="text-heading">
                      {slotLabel(slot)}{" "}
                      <span className="text-[14px] text-muted">
                        {paid ? `· Paid online: ${paid.name}` : blocked ? `· Blocked: ${blocked.note}` : "· Free"}
                      </span>
                    </span>
                    {!paid && (
                      <button
                        type="button"
                        disabled={busy === id}
                        onClick={() => void block(cur, slot, !blocked)}
                        className={`min-h-11 rounded-full px-4 text-[15px] disabled:opacity-50 ${
                          blocked
                            ? "border border-chalk bg-transparent text-heading"
                            : "border-0 bg-saffron font-semibold text-on-saffron"
                        }`}
                      >
                        {busy === id ? "…" : blocked ? "Free this slot" : "Block this slot"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {error && <p className="m-0 mt-3 text-delete">{error}</p>}
      </section>
    </>
  );
}
