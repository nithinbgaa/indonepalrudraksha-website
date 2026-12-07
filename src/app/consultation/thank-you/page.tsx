import type { Metadata } from "next";
import { SiteHeader } from "@/components/layout/header";
import { SiteFooter } from "@/components/layout/footer";
import { ThankYou } from "./thank-you";

// The booking card sends the visitor here after an online payment (?no=CB-…&paid=1). The conversion is counted on
// the booking card, so this page only confirms the booking and offers WhatsApp.
export const metadata: Metadata = {
  title: "Thank you",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main
        id="main"
        style={{ background: "radial-gradient(ellipse 70% 60% at 50% 30%, #F2C97F 0%, #DDA654 50%, #D39C49 100%)" }}
      >
        <ThankYou />
      </main>
      <SiteFooter />
    </>
  );
}
