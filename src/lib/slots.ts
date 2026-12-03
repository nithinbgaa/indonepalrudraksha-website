// Consultation calendar maths, always in IST (UTC+5:30) whatever the visitor's time zone.
// A "day" is a Date whose UTC fields hold the IST calendar date at 00:00.

import { useSyncExternalStore } from "react";
import { consultation } from "@/data/site";

const IST = 330 * 60000;
export const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const istNow = () => new Date(Date.now() + IST); // read with getUTC*
export function istToday() {
  const n = istNow();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

const hm = (m: number) => {
  const h = Math.floor(m / 60),
    mm = m % 60,
    h12 = ((h + 11) % 12) + 1;
  return `${h12}:${mm < 10 ? "0" : ""}${mm}`;
};
const ap = (m: number) => (m < 720 ? "AM" : "PM");
export function slotLabel(start: number) {
  const end = start + consultation.durationMinutes;
  return `${hm(start)}${ap(start) === ap(end) ? "" : " " + ap(start)} – ${hm(end)} ${ap(end)}`;
}
export const dayName = (d: Date) => `${WD[d.getUTCDay()]}, ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
export function weekLabel(start: Date) {
  const end = addDays(start, 6);
  return start.getUTCMonth() === end.getUTCMonth()
    ? `${MONTH[start.getUTCMonth()]} ${start.getUTCDate()} – ${end.getUTCDate()}`
    : `${start.getUTCDate()} ${MO[start.getUTCMonth()]} – ${end.getUTCDate()} ${MO[end.getUTCMonth()]}`;
}

export interface SlotInfo {
  start: number;
  open: boolean; // can be booked now
  booked: boolean; // taken (paid, being paid, or blocked by staff)
}
export interface DayInfo {
  date: Date;
  key: string;
  past: boolean;
  closed: boolean;
  slots: SlotInfo[];
  open: number; // slots that can still be booked
}

/** Taken slots per IST day, from /api/slots: {"2026-12-05": [660, 930]}. */
export type Taken = Record<string, number[]>;

export function dayInfo(date: Date, taken: Taken | null = null): DayInfo {
  const today = istToday();
  const cutoff = istNow().getTime() + consultation.minLeadMinutes * 60000;
  const key = dayKey(date);
  const past = date < today;
  const closed = consultation.closedWeekdays.includes(date.getUTCDay());
  const gone = taken?.[key] ?? [];
  const slots = consultation.slots.map((s) => {
    const booked = gone.includes(s);
    return { start: s, booked, open: !past && !closed && !booked && date.getTime() + s * 60000 > cutoff };
  });
  return { date, key, past, closed, slots, open: slots.filter((s) => s.open).length };
}

export function weekDays(week: number, taken: Taken | null = null): DayInfo[] {
  const today = istToday();
  const start = addDays(today, -((today.getUTCDay() + 6) % 7) + week * 7); // Monday
  return Array.from({ length: 7 }, (_, i) => dayInfo(addDays(start, i), taken));
}

/** The first day from today with a slot that can be booked, within the bookable weeks. */
export function nextOpenDay(taken: Taken | null): DayInfo | null {
  const today = istToday();
  for (let i = 0; i < (consultation.weeksAhead + 1) * 7; i++) {
    const d = dayInfo(addDays(today, i), taken);
    if (d.open > 0) return d;
  }
  return null;
}

export const CONSULT_KEY = "inr-consult-v1";
export interface ChosenSlot {
  day: string; // YYYY-MM-DD (IST)
  start: number; // minutes from midnight IST
  label: string; // "Mon, 16 Nov · 11:00 – 11:30 AM IST"
  bookingNo?: string; // set once paid online
  amount?: number; // rupees paid online
}

// Taken slots, fetched once per page view from /api/slots (worker/consult.js) and again after a failed booking.
// null while loading or if online booking is off; the calendar then shows every slot as free.
let takenState: Taken | null = null;
let takenStarted = false;
const takenSubs = new Set<() => void>();

export function refreshTaken() {
  takenStarted = true;
  let tester = false;
  try {
    tester = localStorage.getItem("inr-test-checkout") === "1"; // see src/lib/checkout.ts
  } catch {}
  fetch(tester ? "/api/slots?mode=test" : "/api/slots", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      if (j?.taken) {
        takenState = j.taken as Taken;
        takenSubs.forEach((f) => f());
      }
    })
    .catch(() => {});
}

export function useTaken(): Taken | null {
  return useSyncExternalStore(
    (f) => {
      takenSubs.add(f);
      if (!takenStarted) refreshTaken();
      return () => takenSubs.delete(f);
    },
    () => takenState,
    () => null,
  );
}
