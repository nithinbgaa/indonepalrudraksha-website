"use client";

import Link from "next/link";
import { useSearch } from "@/lib/client-store";
import { whatsappLink } from "@/lib/format";
import { WhatsAppIcon } from "@/components/ui/icons";

export function OrderDone() {
  const q = new URLSearchParams(useSearch());
  const no = (q.get("no") || "").replace(/[^A-Z0-9-]/gi, "").slice(0, 20);
  const paid = q.get("paid") === "1";
  return (
    <div className="flex flex-col items-start gap-5 rounded-[22px] border border-[rgba(142,195,224,0.3)] bg-card p-5 sm:p-7">
      <h2 className="m-0 font-display text-[28px] font-normal text-heading">
        {paid ? "Payment received" : "We're confirming your payment"}
      </h2>
      {no && <span className="text-sm tracking-[0.12em] text-chalk">Order no. {no}</span>}
      <p className="m-0 text-body">
        {paid
          ? "Thank you. We dispatch within 2 working days and delivery in India is free. Razorpay has sent your payment receipt by email or SMS."
          : "If money was taken from your account, your order is safe: we confirm it as soon as Razorpay tells us. If not, you can try again from your cart."}
      </p>
      <a
        href={whatsappLink(`Namaste! I've placed order ${no || ""} on the website. Please share the delivery updates here.`)}
        target="_blank"
        rel="noopener"
        data-conversion="none"
        className="flex min-h-12 items-center gap-2 rounded-full bg-saffron px-6 font-semibold text-on-saffron no-underline hover:text-on-saffron"
      >
        <WhatsAppIcon size={18} />
        Delivery updates on WhatsApp
      </a>
      <Link href="/" className="text-chalk">
        Back to the shop
      </Link>
    </div>
  );
}
