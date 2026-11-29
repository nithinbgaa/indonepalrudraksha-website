import { mukhi } from "@/data/beads";

// Price list for the checkout (worker/index.js reads it, so the browser can never set its own prices).
// Built from src/data/beads.ts at build time. Only beads that are for sale online appear.
export const dynamic = "force-static";

export function GET() {
  const prices: Record<string, { title: string; normal: number; collector: number }> = {};
  for (const b of mukhi) {
    if (b.available && b.prices) prices[b.slug] = { title: b.title, ...b.prices };
  }
  return Response.json(prices);
}
