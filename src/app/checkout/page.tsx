import type { Metadata } from "next";
import { TextPage } from "@/components/layout/text-page";
import { CheckoutView } from "./checkout-view";

export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

export default function Checkout() {
  return (
    <TextPage
      eyebrow="Checkout"
      title="Delivery and payment"
      intro="Delivery anywhere in India from ₹100, by state. Pay securely by UPI, card, net banking or EMI."
      plain
    >
      <CheckoutView />
    </TextPage>
  );
}
