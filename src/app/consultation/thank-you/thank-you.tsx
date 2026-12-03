"use client";

import Link from "next/link";
import { useLocal, useSearch } from "@/lib/client-store";
import { consultation, site } from "@/data/site";
import { inr, whatsappLink } from "@/lib/format";
import { CONSULT_KEY, type ChosenSlot } from "@/lib/slots";
import { bookingMessage } from "@/components/home/booking";
import { Check, WhatsAppIcon } from "@/components/ui/icons";

export function ThankYou() {
  const raw = useLocal(CONSULT_KEY);
  const q = new URLSearchParams(useSearch());
  const no = (q.get("no") || "").replace(/[^A-Z0-9-]/gi, "").slice(0, 20);
  const paid = q.get("paid") === "1";
  const online = no !== "";

  let chosen: ChosenSlot | null = null;
  try {
    const v = JSON.parse(raw || "null");
    if (v && v.label) chosen = v;
  } catch {}
  if (chosen && online && !chosen.bookingNo) chosen = { ...chosen, bookingNo: no };

  return (
    <div role="status" className="mx-auto flex max-w-[620px] flex-col items-center gap-4 px-6 py-24 text-center">
      <span
        aria-hidden="true"
        className="flex size-16 items-center justify-center rounded-full border border-line text-heading shadow-[0_0_24px_rgba(140,200,240,0.45)]"
      >
        <Check size={28} />
      </span>
      <h1 className="glow-heading m-0 font-display text-[clamp(30px,4vw,44px)] leading-[1.15] font-normal text-heading">
        {online ? (paid ? "Your consultation is booked" : "We're confirming your payment") : "Thank you"}
      </h1>
      {online && <span className="text-sm tracking-[0.12em] text-chalk">Booking no. {no}</span>}
      {chosen && (
        <span className="text-lg text-chalk">
          {online ? "" : "Preferred slot: "}
          {chosen.label}
        </span>
      )}
      <p className="m-0 text-body">
        {online
          ? paid
            ? `Payment received${chosen?.amount ? ` (${inr(chosen.amount)})` : ""}. Your slot with ${site.founder.name} is reserved. We will send the call details on WhatsApp within ${consultation.confirmWithinHours} hours. Razorpay has sent your receipt by email or SMS.`
            : "If money was taken from your account, your booking is safe: we confirm it as soon as Razorpay tells us. If not, you can book again from the consultation page."
          : `We will confirm your slot with ${site.founder.name} on WhatsApp within ${consultation.confirmWithinHours} hours and share our payment details to pay by UPI or bank transfer.`}{" "}
        Keep your birth details handy for the call.
      </p>
      <a
        href={whatsappLink(bookingMessage(chosen, online))}
        data-conversion="none"
        target="_blank"
        rel="noopener"
        className="mt-2 flex min-h-[52px] items-center gap-2.5 rounded-full bg-saffron px-7 text-[17px] font-semibold text-on-saffron no-underline hover:text-on-saffron"
      >
        <WhatsAppIcon size={20} />
        {online ? "Message us on WhatsApp" : "Send booking on WhatsApp"}
      </a>
      <span className="text-sm text-muted">
        {online
          ? "Optional: it lets us reach you faster with the call details."
          : "Sending it helps us confirm faster."}
      </span>
      <span lang="sa" className="font-deva text-xl text-line">
        ॐ नमः शिवाय
      </span>
      <Link href="/" className="inline-flex min-h-11 items-center text-line">
        Back to the shop
      </Link>
    </div>
  );
}
