// Prices that depend on the customer's choices: the delivery charge (by state) and the consultation fee (launch
// offer until consultation.offerEnds). worker/ reads the same settings from /shop-config.json, so the amount
// charged always matches what the page shows.

import { consultation, shipping } from "@/data/site";

/** Delivery charge in rupees for a state from INDIAN_STATES, or null before a state is chosen. */
export function shippingFee(state: string): number | null {
  if (!state) return null;
  return shipping.rates.find((r) => r.states.includes(state))?.fee ?? shipping.otherFee;
}

export const shippingRange = () => {
  const fees = [...shipping.rates.map((r) => r.fee), shipping.otherFee];
  return { min: Math.min(...fees), max: Math.max(...fees) };
};

/** Consultation fee for a booking made on this IST date (YYYY-MM-DD). */
export const consultFeeOn = (istDay: string) =>
  istDay <= consultation.offerEnds ? consultation.fee : consultation.regularFee;

/** Whether the launch offer applies on this IST date (and is actually a discount). */
export const offerOn = (istDay: string) =>
  istDay <= consultation.offerEnds && consultation.fee < consultation.regularFee;

/** "31 Dec" from "2026-12-31". */
export function offerEndsLabel() {
  const [, m, d] = consultation.offerEnds.split("-").map(Number);
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]}`;
}
