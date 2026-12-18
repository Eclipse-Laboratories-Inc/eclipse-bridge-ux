"use client";

import React, { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const NOTICE_URL = "https://docs.eclipse.xyz/";

// Both deadlines are 12:00 UTC; the copy appends "(UTC)".
const WITHDRAW_DEADLINE = "Feb 15, 2027, 12:00";
const CLAIM_DEADLINE = "Feb 28, 2027, 12:00";
const WITHDRAW_DEADLINE_SHORT = "Feb 15, 12:00";
const CLAIM_DEADLINE_SHORT = "Feb 28, 12:00";

// Pages whose flows move ETH; every other page refers to "assets".
const ETH_PATHS = new Set(["/", "/bridge", "/gas-station"]);

const ACCENT = "#F5A55B";

// Circled "!" in the banner's orange; the shared WarningIcon is hard-coded red.
const AlertCircleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke={ACCENT} strokeWidth="2" />
    <path d="M12 7.5v5.5M12 16.5h.01" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const ShutdownBanner: React.FC = () => {
  const pathname = usePathname();
  const isEth = ETH_PATHS.has(pathname ?? "/");
  const bannerRef = useRef<HTMLDivElement>(null);

  // Publish the banner's height (it wraps to more lines on narrow screens) so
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

  const linkClassName =
    "text-[#F5A55B] underline underline-offset-2 font-semibold hover:text-[#FFC48A]";

  return (
    <div
      ref={bannerRef}
      role="alert"
      className="relative z-10 w-full flex items-center justify-center gap-[10px] px-[16px] py-[10px] bg-[#3A2A1C] border-b border-[#F5A55B33] text-white text-[13px] leading-[18px] font-semibold"
    >
      <AlertCircleIcon className="w-[20px] h-[20px] shrink-0" />
      <p className="text-left">
        {/* Desktop copy */}
        <span className="hidden md:inline">
          Eclipse mainnet is winding down.{" "}
          {isEth ? "Start ETH withdrawals" : "Start withdrawing your assets"} by{" "}
          {WITHDRAW_DEADLINE} (UTC) and claim through this website by {CLAIM_DEADLINE} (UTC).
          See{" "}
          <a
            href={NOTICE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClassName}
          >
            withdrawal instructions and deadlines here →
          </a>
        </span>
        {/* Mobile copy */}
        <span className="md:hidden">
          Eclipse mainnet is winding down. Withdraw {isEth ? "ETH" : "assets"} by{" "}
          {WITHDRAW_DEADLINE_SHORT} · Claim by {CLAIM_DEADLINE_SHORT} (UTC).{" "}
          <a
            href={NOTICE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${linkClassName} whitespace-nowrap`}
          >
            Details →
          </a>
        </span>
      </p>
    </div>
  );
};
