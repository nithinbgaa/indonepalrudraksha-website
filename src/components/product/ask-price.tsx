"use client";

import Link from "next/link";

// Items without a published price: optional bead-size choice, then "Ask for price" on WhatsApp.

import { useRef, useState } from "react";
import { MobileBar, useBelowFold } from "./mobile-bar";
import { askPriceMessage, whatsappLink } from "@/lib/format";
import { WhatsAppIcon } from "@/components/ui/icons";

export function AskPrice({ name, sizes = [], consultText }: { name: string; sizes?: string[]; consultText: string }) {
  const [size, setSize] = useState<string | null>(sizes[1] ?? sizes[0] ?? null);
  const mainLink = useRef<HTMLAnchorElement>(null);
  const barVisible = useBelowFold(mainLink);
  const href = whatsappLink(askPriceMessage(name, size));
  return (
    <>
      {sizes.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span id="size-label" className="text-[13px] tracking-[0.2em] text-line uppercase">
            Bead size
          </span>
          <div role="radiogroup" aria-labelledby="size-label" className="flex flex-wrap gap-2.5">
            {sizes.map((z) => {
              const on = z === size;
              return (
                <button
                  key={z}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setSize(z)}
                  className={`min-h-12 min-w-[84px] rounded-full border px-[18px] text-base font-medium ${
                    on
                      ? "border-chalk bg-saffron text-on-saffron"
                      : "border-edge bg-[rgba(255,243,220,0.5)] text-body hover:border-chalk"
                  }`}
                >
                  {z}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-3 border-t border-hairline pt-[22px]">
        <a
          ref={mainLink}
          href={href}
          data-conversion="askPrice"
          target="_blank"
          rel="noopener"
          className="flex min-h-14 items-center justify-center gap-2.5 rounded-full bg-saffron text-lg font-semibold text-on-saffron no-underline shadow-[0_0_24px_rgba(90,35,8,0.22)] hover:bg-[#EBAA63] hover:text-on-saffron"
        >
          <WhatsAppIcon size={20} />
          Ask for price on WhatsApp
        </a>
        <span className="text-sm text-muted">
          We reply with today&apos;s price and availability, then share our payment details to pay by UPI or bank
          transfer.
        </span>
        <Link
          href="/consultation/"
          className="inline-flex min-h-11 items-center self-start border-b border-edge text-[15px] text-chalk no-underline"
        >
          {consultText}
        </Link>
      </div>
      <MobileBar show={barVisible}>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-display text-lg text-heading">{name}</span>
          <span className="text-[13px] text-muted">Price on request{size ? ` · ${size}` : ""}</span>
        </span>
        <a
          href={href}
          data-conversion="askPrice"
          target="_blank"
          rel="noopener"
          className="flex min-h-12 flex-none items-center gap-2 rounded-full bg-saffron px-5 text-base font-semibold text-on-saffron no-underline hover:text-on-saffron"
        >
          <WhatsAppIcon size={18} />
          Ask for price
        </a>
      </MobileBar>
    </>
  );
}
