"use client";

// Is online payment (Razorpay checkout) switched on? Asked once per page view from /api/checkout, which says
// yes only when the Razorpay keys are set in Cloudflare. null while we don't know yet.
// With Razorpay *test* keys (rzp_test_…) the checkout is shown only to testers, so real customers never make a
// fake payment: open any page with ?test-checkout=1 to become a tester on that browser, ?test-checkout=0 to stop.

import { useSyncExternalStore } from "react";

/** Payment methods switched on for the Razorpay account. emiMin is the smallest EMI order in paise (0 = unknown). */
export type Methods = { upi: boolean; card: boolean; netbanking: boolean; emi: boolean; emiMin: number };
export type CheckoutState = { enabled: boolean; keyId: string; test: boolean; methods: Methods | null } | null;

const TESTER_KEY = "inr-test-checkout";

function isTester() {
  try {
    const q = new URLSearchParams(location.search).get("test-checkout");
    if (q === "1") localStorage.setItem(TESTER_KEY, "1");
    if (q === "0") localStorage.removeItem(TESTER_KEY);
    return localStorage.getItem(TESTER_KEY) === "1";
  } catch {
    return false;
  }
}

// Remember ?test-checkout=… on whatever page it is opened (this module loads with the cart on every page).
if (typeof window !== "undefined") isTester();

let state: CheckoutState = null;
let started = false;
const subs = new Set<() => void>();

function load() {
  if (started) return;
  started = true;
  const done = (s: CheckoutState) => {
    state = s;
    subs.forEach((f) => f());
  };
  fetch("/api/checkout", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => {
      const keyId = j?.enabled ? String(j.keyId) : "";
      const test = keyId.startsWith("rzp_test_");
      done({ enabled: Boolean(keyId) && (!test || isTester()), keyId, test, methods: j?.methods ?? null });
    })
    .catch(() => done({ enabled: false, keyId: "", test: false, methods: null }));
}

export function useCheckout(): CheckoutState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      load();
      return () => subs.delete(cb);
    },
    () => state,
    () => null,
  );
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void;
    };
  }
}

/** Loads Razorpay's checkout script once. */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(Boolean(window.Razorpay));
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];
