import type { Metadata } from "next";
import Link from "next/link";
import { consultation, site } from "@/data/site";
import { inr } from "@/lib/format";
import { offerEndsLabel } from "@/lib/pricing";
import { TextPage } from "@/components/layout/text-page";

export const metadata: Metadata = {
  title: "Terms of use",
  alternates: { canonical: "/terms/" },
};

export default function Terms() {
  return (
    <TextPage eyebrow="Legal" title="Terms of use" updated="3 December 2026">
      <p>
        This website is run by {site.legal.name}, a {site.legal.type} trading as {site.legal.tradeName} ({site.name}),
        GSTIN {site.legal.gstin}, registered at {site.legal.registeredOffice.join(", ")}, with a place of business at{" "}
        {site.address.join(", ")} (“we”, “us”). By using it or ordering from us you agree to these terms.
      </p>
      <h2>Products</h2>
      <ul>
        <li>
          Rudraksha are natural; each bead differs slightly in size, shape and colour from the drawings and photos.
        </li>
        <li>
          Prices are in Indian rupees and include GST. Delivery within India is charged by state and shown at checkout
          before you pay (see <Link href="/shipping-and-returns/">shipping and returns</Link>).
        </li>
        <li>Prices of malas, bracelets and rare beads are given on request and confirmed on WhatsApp.</li>
        <li>
          An order placed at checkout is accepted when your payment succeeds. An order placed on WhatsApp is accepted
          when we confirm it there and you complete payment.
        </li>
      </ul>
      <h2>Payments</h2>
      <p>
        At checkout you pay through Razorpay, a payment gateway authorised by the Reserve Bank of India, by credit or
        debit card, UPI, net banking or EMI (EMI is offered for eligible cards and order amounts, on the terms of your
        bank). Your card details are entered on Razorpay&apos;s secure form and never reach us. For orders, price
        enquiries and consultations arranged on WhatsApp, we share our payment details there and you pay by UPI or bank
        transfer to our business account. We never ask for your card number, PIN or OTP. We do not offer cash on
        delivery.
      </p>
      <h2>Consultations</h2>
      <p>
        A horoscope consultation is a {consultation.durationMinutes}-minute call with {site.founder.name}. The fee is
        shown when you book: {inr(consultation.regularFee)}, or {inr(consultation.fee)} for bookings made under our
        launch offer until {offerEndsLabel()} {consultation.offerEnds.slice(0, 4)}. A slot booked and paid for on this
        website is reserved for you as soon as the payment succeeds. The guidance given is traditional and spiritual in
        nature. It is not medical, legal, financial or psychological advice, and is not a substitute for professional
        advice.
      </p>
      <h2>Traditional beliefs</h2>
      <p>
        Descriptions of deities, planets, mantras and benefits reflect traditional belief. We do not promise any
        particular result from wearing a Rudraksha.
      </p>
      <h2>Content</h2>
      <p>
        Text, drawings and photos on this site belong to us or are used with permission. Please do not reuse them
        without asking.
      </p>
      <h2>Law and disputes</h2>
      <p>These terms are governed by the laws of India. Courts in Hyderabad, Telangana have jurisdiction.</p>
      <h2>Contact</h2>
      <p>
        {site.email} · WhatsApp {site.whatsappDisplay}
      </p>
    </TextPage>
  );
}
