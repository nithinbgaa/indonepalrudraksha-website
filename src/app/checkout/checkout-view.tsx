"use client";

// Checkout for priced beads: delivery details → our order (worker/checkout.js) → Razorpay's checkout
// (cards, UPI, net banking, EMI) → signature check → /order/ thank-you page. Prices are worked out again on
// the server from the site's price list, so what is shown here is only a preview.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/lib/cart";
import { INDIAN_STATES, loadRazorpay, useCheckout } from "@/lib/checkout";
import { trackConversion } from "@/lib/ads";
import { sizeLabel } from "@/data/beads";
import { site } from "@/data/site";
import { inr, plural, whatsappLink } from "@/lib/format";
import { shippingFee } from "@/lib/pricing";
import { WhatsAppIcon } from "@/components/ui/icons";

type Fields = "name" | "phone" | "email" | "line1" | "line2" | "city" | "state" | "pin" | "gstin";
const LABELS: Record<Fields, string> = {
  name: "Full name",
  phone: "Mobile number",
  email: "Email (for your receipt)",
  line1: "House / flat, street",
  line2: "Area, landmark (optional)",
  city: "City / town",
  state: "State",
  pin: "PIN code",
  gstin: "GSTIN",
};
const HELP: Partial<Record<Fields, string>> = {
  name: "Enter your full name.",
  phone: "Enter a 10-digit Indian mobile number.",
  email: "Enter a valid email address, or leave it empty.",
  line1: "Enter your house or flat number and street.",
  city: "Enter your city or town.",
  state: "Choose your state.",
  pin: "Enter a 6-digit PIN code.",
  gstin: "Enter a valid 15-character GSTIN, or untick the GST invoice box.",
};

type PayMethod = "upi" | "card" | "netbanking" | "emi";
const METHODS: { id: PayMethod; label: string; note: string; block: string }[] = [
  { id: "upi", label: "UPI", note: "Google Pay, PhonePe, Paytm or any UPI app", block: "Pay by UPI" },
  { id: "card", label: "Debit or credit card", note: "Visa, Mastercard, RuPay and more", block: "Pay by card" },
  { id: "netbanking", label: "Net banking", note: "All major Indian banks", block: "Pay by net banking" },
  { id: "emi", label: "EMI", note: "Monthly instalments on eligible cards", block: "Pay in EMI" },
];

const PAY_WORD: Record<PayMethod, string> = {
  upi: "by UPI",
  card: "by card",
  netbanking: "by net banking",
  emi: "in EMI",
};

const card = "rounded-[22px] border border-[rgba(142,195,224,0.3)] bg-card p-5 sm:p-7";
const input =
  "min-h-12 w-full rounded-xl border bg-ground px-3 text-base text-heading outline-none focus-visible:border-chalk";

export function CheckoutView() {
  const cart = useCart();
  const checkout = useCheckout();
  const router = useRouter();
  const [v, setV] = useState<Record<Fields, string>>({
    name: "",
    phone: "",
    email: "",
    line1: "",
    line2: "",
    city: "",
    state: "",
    pin: "",
    gstin: "",
  });
  const [gst, setGst] = useState(false);
  const [bad, setBad] = useState<Fields[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<PayMethod>("upi");

  const set = (k: Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setV((o) => ({ ...o, [k]: e.target.value }));
    setBad((b) => b.filter((x) => x !== k));
  };

  if (!cart.ready) return <p className="m-0 text-muted">Loading your cart…</p>;
  if (!cart.lines.length) {
    return (
      <div className={`${card} flex flex-col items-start gap-4`}>
        <p className="m-0 text-body">Your cart is empty.</p>
        <Link
          href="/#collection"
          className="flex min-h-12 items-center rounded-full bg-saffron px-6 font-semibold text-on-saffron no-underline hover:text-on-saffron"
        >
          Browse the Rudraksha collection
        </Link>
      </div>
    );
  }

  const field = (k: Fields, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1.5 text-[14px] text-muted">
      {LABELS[k]}
      <input
        value={v[k]}
        onChange={set(k)}
        aria-invalid={bad.includes(k) || undefined}
        className={`${input} ${bad.includes(k) ? "border-delete" : "border-edge"}`}
        {...props}
      />
      {bad.includes(k) && <span className="text-[13px] text-delete">{HELP[k]}</span>}
    </label>
  );

  // Offer only what the Razorpay account has switched on (all four if Razorpay couldn't be asked). EMI also needs
  // the order to reach the smallest EMI amount.
  const delivery = shippingFee(v.state); // rupees, null until a state is chosen
  const total = cart.total + (delivery ?? 0);
  const m = checkout?.methods;
  const emiMin = m?.emiMin ?? 0;
  const options = METHODS.map((x) => {
    const on = m ? m[x.id] : true;
    const tooSmall = x.id === "emi" && emiMin > 0 && total * 100 < emiMin;
    return { ...x, on, ok: on && !tooSmall, tooSmall };
  }).filter((x) => x.on);
  const chosen = options.find((x) => x.id === method && x.ok) ?? options.find((x) => x.ok);

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    let fromAd = false;
    try {
      fromAd = sessionStorage.getItem("inr-from-ad") === "1";
    } catch {}
    try {
      const r = await fetch("/api/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: cart.lines.map(({ slug, size, qty }) => ({ slug, size, qty })),
          customer: { ...v, gstin: gst ? v.gstin : "" },
          fromAd,
        }),
      });
      const o = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (Array.isArray(o.fields)) setBad(o.fields);
        throw new Error(o.error || "Payment could not be started. Please try again.");
      }
      if (!(await loadRazorpay()) || !window.Razorpay)
        throw new Error("Razorpay could not load. Check your connection.");

      const rzp = new window.Razorpay({
        key: o.keyId,
        order_id: o.razorpayOrderId,
        amount: o.amount,
        currency: "INR",
        name: site.name,
        description: `Order ${o.orderNo}`,
        // open straight on the method chosen on our page; the customer can still switch inside Razorpay
        prefill: chosen ? { ...o.prefill, method: chosen.id } : o.prefill,
        ...(chosen && {
          config: {
            display: {
              blocks: { chosen: { name: chosen.block, instruments: [{ method: chosen.id }] } },
              sequence: ["block.chosen"],
              preferences: { show_default_blocks: true },
            },
          },
        }),
        notes: { order_no: o.orderNo },
        theme: { color: "#e39a4c" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (resp: Record<string, string>) => {
          const check = await fetch("/api/order/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(resp),
          })
            .then((x) => x.json())
            .catch(() => ({ ok: false }));
          trackConversion("order", { transaction_id: o.orderNo, value: o.amount / 100, currency: "INR" });
          cart.clear();
          router.push(`/order/?no=${encodeURIComponent(o.orderNo)}${check.ok ? "&paid=1" : ""}`);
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

  const whatsappOrder = whatsappLink(
    [
      "Namaste! I'd like to order:",
      ...cart.lines.map((l) => `• ${l.bead.title} (${sizeLabel[l.size]}) × ${l.qty} = ${inr(l.price * l.qty)}`),
      `Subtotal: ${inr(cart.total)} (delivery as per state)`,
    ].join("\n"),
  );

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1fr_340px] lg:items-start">
      <form onSubmit={pay} noValidate className={`${card} order-2 flex flex-col gap-4 lg:order-1`}>
        {checkout?.enabled && checkout.test && (
          <p className="m-0 rounded-xl border border-saffron px-3 py-2 text-[14px] text-saffron">
            Test mode: Razorpay test keys are in use, so no real money moves. Only testers see online payment.
          </p>
        )}
        <h2 className="m-0 font-display text-[24px] font-normal text-heading">Delivery details</h2>
        {field("name", { autoComplete: "name", required: true })}
        {field("phone", { autoComplete: "tel-national", inputMode: "numeric", required: true, maxLength: 14 })}
        {field("email", { autoComplete: "email", type: "email", inputMode: "email" })}
        {field("line1", { autoComplete: "address-line1", required: true })}
        {field("line2", { autoComplete: "address-line2" })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("city", { autoComplete: "address-level2", required: true })}
          {field("pin", { autoComplete: "postal-code", inputMode: "numeric", required: true, maxLength: 6 })}
        </div>
        <label className="flex flex-col gap-1.5 text-[14px] text-muted">
          {LABELS.state}
          <select
            value={v.state}
            onChange={set("state")}
            autoComplete="address-level1"
            aria-invalid={bad.includes("state") || undefined}
            className={`${input} ${bad.includes("state") ? "border-delete" : "border-edge"}`}
          >
            <option value="">Choose your state</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {bad.includes("state") && <span className="text-[13px] text-delete">{HELP.state}</span>}
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-body">
          <input
            type="checkbox"
            checked={gst}
            onChange={(e) => setGst(e.target.checked)}
            className="size-5 flex-none accent-saffron"
          />
          I need a GST invoice
        </label>
        {gst && field("gstin", { maxLength: 15, autoCapitalize: "characters" })}

        {checkout?.enabled && options.length > 0 && (
          <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
            <legend className="mb-2 p-0 font-display text-[22px] text-heading">Payment method</legend>
            {options.map((x) => (
              <label
                key={x.id}
                className={`flex min-h-[60px] items-center gap-3 rounded-2xl border px-4 py-2.5 ${
                  chosen?.id === x.id ? "border-saffron bg-ground" : "border-edge"
                } ${x.ok ? "cursor-pointer" : "opacity-55"}`}
              >
                <input
                  type="radio"
                  name="method"
                  value={x.id}
                  checked={chosen?.id === x.id}
                  disabled={!x.ok}
                  onChange={() => setMethod(x.id)}
                  className="size-5 flex-none accent-saffron"
                />
                <span className="flex flex-col">
                  <span className="text-[16px] text-heading">{x.label}</span>
                  <span className="text-[13px] text-muted">
                    {x.tooSmall ? `On orders of ${inr(Math.ceil(emiMin / 100))} and above` : x.note}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {error && (
          <p role="alert" className="m-0 text-delete">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || checkout?.enabled !== true}
          className="flex min-h-[54px] items-center justify-center rounded-full border-0 bg-saffron text-lg font-semibold text-on-saffron disabled:opacity-50"
        >
          {busy
            ? "Opening secure payment…"
            : chosen
              ? `Pay ${inr(total)} ${PAY_WORD[chosen.id]}`
              : `Pay ${inr(total)} securely`}
        </button>
        {checkout && !checkout.enabled && (
          <p className="m-0 text-[15px] text-muted">
            Online payment isn&apos;t available right now. Please{" "}
            <a href={whatsappOrder} target="_blank" rel="noopener" className="text-chalk underline">
              order on WhatsApp
            </a>
            .
          </p>
        )}
        <p className="m-0 text-[13px] leading-normal text-muted">
          Payments are processed securely by Razorpay; card details are entered on Razorpay&apos;s secure form, never on
          our site. EMI is offered on eligible cards, on your bank&apos;s terms. By paying you agree to our{" "}
          <Link href="/terms/">terms</Link>, <Link href="/shipping-and-returns/">shipping and returns</Link> and{" "}
          <Link href="/privacy/">privacy policy</Link>.
        </p>
      </form>

      <aside className={`${card} order-1 flex flex-col gap-3 lg:order-2`}>
        <h2 className="m-0 font-display text-[22px] font-normal text-heading">
          Your order · {plural(cart.count, "item")}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {cart.lines.map((l) => (
            <li key={`${l.slug}:${l.size}`} className="flex justify-between gap-3 text-[15px] text-body">
              <span>
                {l.bead.title} · {sizeLabel[l.size]} × {l.qty}
              </span>
              <span className="text-heading">{inr(l.price * l.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t border-hairline pt-3 text-[15px] text-body">
          <span>Delivery{v.state ? ` to ${v.state}` : ""}</span>
          <span className="text-heading">{delivery == null ? "Choose your state" : inr(delivery)}</span>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-body">Total (incl. GST)</span>
          <span className="font-display text-[26px] text-heading">{inr(total)}</span>
        </div>
        <p className="m-0 text-[13px] text-muted">
          Delivering outside India?{" "}
          <a href={whatsappOrder} target="_blank" rel="noopener" className="text-chalk underline">
            Order on WhatsApp
          </a>{" "}
          and we&apos;ll quote shipping.
        </p>
        <a
          href={whatsappOrder}
          target="_blank"
          rel="noopener"
          className="flex min-h-11 items-center gap-2 self-start text-[15px] text-chalk no-underline"
        >
          <WhatsAppIcon size={16} />
          Questions? Ask us on WhatsApp
        </a>
      </aside>
    </div>
  );
}
