"use client";

import React, { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const NOTICE_URL = "https://docs.eclipse.xyz/";

// Both deadlines are 2027 at 12:00 UTC; the linked docs give the exact times.
const WITHDRAW_DEADLINE = "Feb 15";
const CLAIM_DEADLINE = "Feb 28";

// Pages whose flows move ETH; every other page refers to "assets".
const ETH_PATHS = new Set(["/", "/bridge", "/gas-station"]);

// Solid amber bar with dark text, so it stands out against the black header.
const INK = "#1A1208";

// Circled "!" in the banner's dark ink; the shared WarningIcon is hard-coded red.
const AlertCircleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke={INK} strokeWidth="2" />
    <path d="M12 7.5v5.5M12 16.5h.01" stroke={INK} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const ShutdownBanner: React.FC = () => {
  const pathname = usePathname();
  const isEth = ETH_PATHS.has(pathname ?? "/");
  const bannerRef = useRef<HTMLDivElement>(null);

  // Publish the banner's height (it can still wrap on very narrow screens) so
  // toasts, which globals.css positions from the top of the screen, start
  // below it instead of covering it and the header buttons.
  useEffect(() => {
    const banner = bannerRef.current;
    if (!banner) return;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty("--shutdown-banner-height", `${banner.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(banner);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--shutdown-banner-height");
    };
  }, []);

  return (
    <div
      ref={bannerRef}
      role="alert"
      className="relative z-10 w-full flex justify-center px-[16px] py-[10px] bg-[#E5B65E] text-[#1A1208] text-[13px] leading-[18px] font-medium"
    >
      <div className="flex flex-col items-center text-center">
        {/* The icon sits on the title line so all three lines share one center */}
        <p className="flex items-center gap-[8px] font-semibold">
          <AlertCircleIcon className="w-[18px] h-[18px] shrink-0" />
          Eclipse Mainnet is winding down
        </p>
        {/* Desktop line 2 */}
        <p className="hidden md:block">
          {isEth ? "Start ETH withdrawals" : "Start withdrawing your assets"} before{" "}
          {WITHDRAW_DEADLINE}. Claim thru this website before {CLAIM_DEADLINE}.
        </p>
        {/* Phone line 2: shorter so it stays on one line */}
        <p className="md:hidden">
          Withdraw {isEth ? "ETH" : "assets"} by {WITHDRAW_DEADLINE} · Claim by {CLAIM_DEADLINE}
        </p>
        <p>
          <a
            href={NOTICE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 font-semibold hover:opacity-70"
          >
            Withdrawal instructions and deadlines here
          </a>
        </p>
      </div>
    </div>
  );
};
