import Link from "next/link";
import { site } from "@/data/site";
import { whatsappLink } from "@/lib/format";
import { asset } from "@/lib/asset";
import { CookieSettingsButton } from "./consent";

const link = "flex min-h-11 items-center text-body no-underline hover:text-heading lg:min-h-0 lg:py-0.5";

// Credit for the studio that built and maintains the site: its logo, unchanged, on a cream badge.
const CREDIT = { href: "https://begoodatai.com/private-ai/" };

export function SiteFooter() {
  return (
    <footer id="contact" className="stage relative overflow-hidden border-t border-hairline bg-deepest text-body">
      <div className="relative mx-auto flex max-w-[1200px] flex-col gap-12 px-6 pt-16 pb-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4 lg:gap-10">
          <div className="col-span-2 flex flex-col gap-3.5 lg:col-span-1">
            <span className="font-display text-2xl text-heading">{site.name}</span>
            <span className="max-w-[260px] text-[15px] text-muted">
              Genuine Nepali Rudraksha, 1 to 16 Mukhi and rare beads.
            </span>
          </div>
          <nav aria-label="Shop" className="flex flex-col text-[15px] lg:gap-2">
            <span className="text-[13px] tracking-[0.2em] text-line uppercase">Shop</span>
            <Link href="/#collection" className={link}>
              1 – 5 Mukhi
            </Link>
            <Link href="/#collection" className={link}>
              6 – 10 Mukhi
            </Link>
            <Link href="/#collection" className={link}>
              11 – 16 Mukhi
            </Link>
            <Link href="/#collection" className={link}>
              Rare beads
            </Link>
            <Link href="/#malas" className={link}>
              Malas
            </Link>
            <Link href="/#malas" className={link}>
              Bracelets
            </Link>
            <Link href="/consultation/" className={link}>
              Horoscope consultation
            </Link>
          </nav>
          <nav aria-label="Help" className="flex flex-col text-[15px] lg:gap-2">
            <span className="text-[13px] tracking-[0.2em] text-line uppercase">Help</span>
            <Link href="/#promise" className={link}>
              Our promise
            </Link>
            <Link href="/how-to-wear/" className={link}>
              How to wear Rudraksha
            </Link>
            <Link href="/shipping-and-returns/" className={link}>
              Shipping and returns
            </Link>
            <Link href="/cancellation-and-refunds/" className={link}>
              Cancellation and refunds
            </Link>
            <Link href="/terms/" className={link}>
              Terms of use
            </Link>
            <Link href="/privacy/" className={link}>
              Privacy policy
            </Link>
            <CookieSettingsButton
              className={`${link} cursor-pointer border-0 bg-transparent p-0 text-left text-[15px]`}
            />
          </nav>
          <div className="col-span-2 flex flex-col gap-2 text-[15px] lg:col-span-1">
            <span className="text-[13px] tracking-[0.2em] text-line uppercase">Contact</span>
            <a href={`tel:${site.phone}`} className={link}>
              Call {site.phoneDisplay}
            </a>
            <a href={whatsappLink()} target="_blank" rel="noopener" className={link}>
              WhatsApp {site.whatsappDisplay}
            </a>
            <span className="text-muted">{site.hours}</span>
            <a href={`mailto:${site.email}`} className={`${link} break-all`}>
              {site.email}
            </a>
            <address className="text-muted not-italic">
              {site.address.map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))}
            </address>
          </div>
        </div>
        <div className="flex max-w-[900px] flex-col gap-2 text-[13px] leading-normal text-muted">
          <p className="m-0">
            <strong className="font-semibold text-body">{site.legal.tradeName}</strong> · Proprietor {site.legal.name} ·
            GSTIN: {site.legal.gstin}
          </p>
          <p className="m-0">
            {site.legal.tradeName} guarantees the authenticity and natural origin of every bead, not specific outcomes.
            Rudraksha, mantras and astrology are traditional spiritual practices; descriptions of deities, planets and
            benefits reflect traditional belief, and a consultation is not a substitute for medical, legal or financial
            advice.
          </p>
        </div>
        <div className="flex flex-col gap-4 border-t border-[rgba(242,196,119,0.2)] pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span>
              © {new Date().getFullYear()} {site.name}
            </span>
            <span lang="sa" className="font-deva text-line">
              ॐ नमः शिवाय
            </span>
          </div>
          {/* Credit for the studio that built and maintains the site (added 2026-12-23 at Rado's request). */}
          <a
            href={CREDIT.href}
            target="_blank"
            rel="noopener"
            data-conversion="none"
            aria-label="Website built and maintained by BeGoodAtAI (opens in a new tab)"
            className="group flex items-center gap-3 self-end no-underline! sm:self-auto"
          >
            <span className="text-right text-[12px] leading-tight tracking-[0.1em] text-muted uppercase group-hover:text-heading">
              Website built and
              <br className="sm:hidden" /> maintained by
            </span>
            <span className="rounded-lg bg-[#FFF8EC] px-2.5 py-1.5 transition-transform group-hover:-translate-y-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={asset("/images/begoodatai-logo.png")}
                alt="BeGoodAtAI"
                width={150}
                height={27}
                className="block h-[27px] w-auto"
              />
            </span>
          </a>
        </div>
      </div>
    </footer>
  );
}
