"use client";

import React, { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { WarningIcon } from "../icons";

// TODO: replace with the real shutdown notice URL before merge.
const NOTICE_URL = "https://example.com/eclipse-mainnet-shutdown-notice";

// Both deadlines are 12:00 UTC; the copy appends "(UTC)".
const WITHDRAW_DEADLINE = "Feb 15, 2027, 12:00";
const CLAIM_DEADLINE = "Feb 28, 2027, 12:00";
const WITHDRAW_DEADLINE_SHORT = "Feb 15, 12:00";
const CLAIM_DEADLINE_SHORT = "Feb 28, 12:00";

// Pages whose flows move ETH; every other page refers to "assets".
const ETH_PATHS = new Set(["/", "/bridge", "/gas-station"]);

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

  const linkClassName = "underline font-semibold whitespace-nowrap hover:text-white";

  return (
    <div
      ref={bannerRef}
      role="alert"
      className="relative z-10 w-full flex items-center justify-center gap-[10px] px-[16px] py-[10px] bg-[#EB4D4D1A] border-b border-[#EB4D4D4D] text-[#FFFFFFCC] text-[13px] leading-[18px] font-medium"
    >
      <WarningIcon className="w-[20px] h-[20px] shrink-0" />
      <p className="text-left">
        {/* Desktop copy */}
        <span className="hidden md:inline">
          Eclipse mainnet is winding down.{" "}
          {isEth ? "Start ETH withdrawals" : "Start withdrawing your assets"} by{" "}
          {WITHDRAW_DEADLINE} (UTC) and claim through this website by {CLAIM_DEADLINE} (UTC).
          See withdrawal instructions and deadlines{" "}
          <a href={NOTICE_URL} target="_blank" rel="noopener noreferrer" className={linkClassName}>
            here →
          </a>
        </span>
        {/* Mobile copy */}
        <span className="md:hidden">
          Eclipse mainnet is winding down. Withdraw {isEth ? "ETH" : "assets"} by{" "}
          {WITHDRAW_DEADLINE_SHORT} · Claim by {CLAIM_DEADLINE_SHORT} (UTC).{" "}
          <a href={NOTICE_URL} target="_blank" rel="noopener noreferrer" className={linkClassName}>
            Details →
          </a>
        </span>
      </p>
    </div>
  );
};
