import type { Metadata } from "next";
import { TextPage } from "@/components/layout/text-page";
import { OrderDone } from "./order-done";

export const metadata: Metadata = {
  title: "Thank you for your order",
  robots: { index: false, follow: false },
};

export default function Order() {
  return (
    <TextPage eyebrow="Order" title="Thank you" plain>
      <OrderDone />
    </TextPage>
  );
}
