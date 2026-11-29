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
      intro="Free delivery anywhere in India. Pay securely by card, UPI, net banking or EMI."
      plain
    >
      <CheckoutView />
    </TextPage>
  );
}
