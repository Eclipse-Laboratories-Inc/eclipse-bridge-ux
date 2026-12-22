"use client";

import React, { useEffect, useRef } from "react";

const NOTICE_URL = "https://docs.eclipse.xyz/";

// Both deadlines are 2027 at 12:00 UTC; the linked docs give the exact times.
const WITHDRAW_DEADLINE = "Feb 15";
const CLAIM_DEADLINE = "Feb 28";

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
  const bannerRef = useRef<HTMLDivElement>(null);

  // Publish the banner's height (it is a line taller on phones) so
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

  const deadlines = (
    <>
      <span>Start withdrawals before {WITHDRAW_DEADLINE}</span>
      <span className="hidden md:inline"> · </span>
      {/* Phones put the claim deadline and link on their own line */}
      <br className="md:hidden" />
      <span>Claim here before {CLAIM_DEADLINE}</span> ·{" "}
      <a
        href={NOTICE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-bold underline underline-offset-2 whitespace-nowrap hover:opacity-70"
      >
        Instructions ↗
      </a>
    </>
  );

  return (
    <div
      ref={bannerRef}
      role="alert"
      className="relative z-10 w-full flex justify-center px-[16px] py-[10px] bg-[#E5B65E] text-[#1A1208] text-[14px] leading-[20px] font-medium"
    >
      <div className="flex flex-col items-center text-center">
        {/* The icon sits on the title line so both lines share one center */}
        <p className="flex items-center gap-[8px] text-[16px] leading-[22px] font-bold">
          <AlertCircleIcon className="w-[18px] h-[18px] shrink-0" />
          Eclipse Mainnet is winding down
        </p>
        <p>{deadlines}</p>
      </div>
    </div>
  );
};
