import Link from "next/link";
import type { Metadata } from "next";
import { consultation, site } from "@/data/site";
import { TextPage } from "@/components/layout/text-page";

export const metadata: Metadata = {
  title: "Cancellation and refunds",
  description: "Cancelling an order or a horoscope consultation, and how refunds are made.",
  alternates: { canonical: "/cancellation-and-refunds/" },
};

export default function Refunds() {
  return (
    <TextPage eyebrow="Help" title="Cancellation and refunds" updated="3 December 2026">
      <h2>Orders</h2>
      <ul>
        <li>
          You can cancel an order any time before it is dispatched by messaging us on WhatsApp. We refund you in full.
        </li>
        <li>
          After dispatch, see our <Link href="/shipping-and-returns/">shipping and returns policy</Link>.
        </li>
        <li>If an item you paid for turns out to be unavailable, we offer an alternative or refund you in full.</li>
      </ul>
      <h2>Horoscope consultations</h2>
      <ul>
        <li>
          A slot booked and paid for on this website is reserved for you, and we send the call details on WhatsApp
          within {consultation.confirmWithinHours} hours. A time requested on WhatsApp is a preference until we confirm
          it. If we ever cannot hold your slot, we offer another time; if none suits you, we refund the full fee you
          paid.
        </li>
        <li>To reschedule, message us on WhatsApp at least {consultation.rescheduleHours} hours before your slot.</li>
        <li>
          If you cancel at least {consultation.cancelHours} hours before your slot, we refund you in full. Later
          cancellations and missed calls are not refunded.
        </li>
        <li>If we need to cancel, you can choose a new time or a full refund.</li>
      </ul>
      <h2>How refunds are paid</h2>
      <p>
        Approved refunds go back the way you paid, within 5–7 working days of approval. Payments made at checkout are
        refunded through Razorpay to the same card, UPI ID or bank account (your bank may take a few more days to show
        it). Payments made by UPI or bank transfer are refunded to the UPI ID or bank account you paid from. For an EMI
        payment, your bank adjusts the EMI plan on its own terms.
      </p>
      <p>
        To ask for a cancellation or refund: call or WhatsApp {site.phoneDisplay} or email{" "}
        <a href={`mailto:${site.email}`}>{site.email}</a> with your order number or payment reference.
      </p>
    </TextPage>
  );
}
