import { consultation, shipping } from "@/data/site";

// Settings the Worker needs to charge the right amount (worker/checkout.js and worker/consult.js read this file):
// delivery charges by state, and the consultation fee, offer date and slot times. Built from src/data/site.ts.
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    shipping,
    consultation: {
      fee: consultation.fee,
      regularFee: consultation.regularFee,
      offerEnds: consultation.offerEnds,
      slots: consultation.slots,
      durationMinutes: consultation.durationMinutes,
      minLeadMinutes: consultation.minLeadMinutes,
      weeksAhead: consultation.weeksAhead,
      closedWeekdays: consultation.closedWeekdays,
    },
  });
}
