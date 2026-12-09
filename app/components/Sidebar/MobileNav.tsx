"use client";

import "./sidebar.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useNetwork } from "@/app/contexts/NetworkContext";
import { NAV_ITEMS, isCurrentPage, isExternalHref, navHref } from "./navItems";

const MenuIcon: React.FC<{ open: boolean }> = ({ open }) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
    {open ? (
      <path d="M5 5L15 15M15 5L5 15" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
    ) : (
      <path d="M3.5 5.5H16.5M3.5 10H16.5M3.5 14.5H16.5" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
    )}
  </svg>
);

/**
 * The page menu on phones, where the sidebar is hidden (below Tailwind's sm).
 * Lives in the header; the list drops down under it.
 */
export const MobileNav: React.FC = () => {
  const [open, setOpen] = useState(false);
  const pathName = usePathname();
  const { selectedOption } = useNetwork();

  // Close after moving to another page.
  useEffect(() => setOpen(false), [pathName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="sm:hidden">
      <button
        type="button"
        className="mobile-nav-button flex items-center justify-center"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={() => setOpen((current) => !current)}
      >
        <MenuIcon open={open} />
      </button>
      {open && (
        <>
          <div
            className="mobile-nav-backdrop"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <nav id="mobile-nav" className="mobile-nav sidebar-tabs flex flex-col">
            {NAV_ITEMS.map(({ name, icon }) => {
              const href = navHref(name, selectedOption);
              const external = isExternalHref(href);
              return (
                <Link
                  key={name}
                  href={href}
                  target={external ? "_blank" : undefined}
                  rel={external ? "noopener noreferrer" : undefined}
                  prefetch={false}
                  // A link to the page already open does not change the path.
                  onClick={() => setOpen(false)}
                  aria-current={isCurrentPage(pathName, name) ? "page" : undefined}
                  className={`mobile-nav-item flex flex-row items-center ${isCurrentPage(pathName, name) ? "highlight-icon" : ""}`}
                >
                  <div className="flex items-center justify-center side-icon-box">
                    {icon}
                  </div>
                  <span>{name}</span>
                </Link>
              );
            })}
          </nav>
        </>
      )}
    </div>
  );
};
