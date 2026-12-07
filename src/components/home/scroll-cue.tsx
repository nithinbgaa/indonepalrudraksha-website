"use client";

// "Scroll to explore": after the hero has glided the page to the founder's photos on its own, visitors may think
// the site scrolls by itself. This golden cue at the bottom of the screen invites them to carry on. It appears once
// the glide has settled, disappears on their first scroll, and a tap takes them to the collection.

import { useEffect, useState } from "react";

export function ScrollCue() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let base = 0;
    let timer = 0;
    const onScroll = () => {
      if (Math.abs(window.scrollY - base) > 60) setShow(false);
    };
    const onGlided = () => {
      timer = window.setTimeout(() => {
        base = window.scrollY;
        setShow(true);
        window.addEventListener("scroll", onScroll, { passive: true });
      }, 250); // the event comes when the glide has landed
    };
    window.addEventListener("inr:hero-glided", onGlided);
    return () => {
      window.removeEventListener("inr:hero-glided", onGlided);
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, []);

  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(18px,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
      <button
        type="button"
        onClick={() => {
          setShow(false);
          document.getElementById("collection")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        aria-label="Scroll down to explore the collection"
        className="cue-enter pointer-events-auto flex items-center gap-3 rounded-full border border-[rgba(242,196,119,0.7)] bg-[rgba(30,10,3,0.78)] py-2 pr-5 pl-2 text-[15px] tracking-[0.12em] whitespace-nowrap text-[#FBE3B0] uppercase shadow-[0_10px_30px_rgba(30,10,3,0.45)] backdrop-blur-sm"
      >
        <span className="relative flex size-10 flex-none items-center justify-center rounded-full bg-[#F0A93E] text-[#2A0E04]">
          <span aria-hidden="true" className="cue-ring absolute inset-0 rounded-full border-2 border-[#F0A93E]" />
          <svg aria-hidden="true" width="18" height="22" viewBox="0 0 18 22" className="cue-bounce">
            <path
              d="M3 3l6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M3 11l6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.55"
            />
          </svg>
        </span>
        Scroll to explore
      </button>
    </div>
  );
}
