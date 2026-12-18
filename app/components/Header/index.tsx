"use client";

import React from "react";
import { ProfileAvatar } from "./ProfileAvatar";
import { MobileNav } from "../Sidebar/MobileNav";
import { ShutdownBanner } from "../ShutdownBanner";

export const Header: React.FC<{ isExtended: boolean }> = ({ isExtended }) => {
  return (
    <>
    <ShutdownBanner />
    {/* relative z-10: on short screens a tall page (the Mint card) is centred
        in a column that overflows up over the header and would swallow clicks
        on the wallet button. The phone menu also drops down from here. */}
    <header className="header relative z-10 w-full bg-black text-green-500 flex items-center justify-between border-b border-white border-opacity-10">
      {/* Phones: no sidebar, so a menu button and the small logo. */}
      <div className="flex items-center sm:hidden">
        <MobileNav />
        <img
          src="/eclipse-e.png"
          alt="Eclipse Logo"
          width={35}
          height={34}
          style={{ marginLeft: "12px", maxWidth: "none" }}
        />
      </div>
      <div
        className="ecl-logo hidden sm:flex items-center space-x-2"
        style={{ width: isExtended ? "215px" : "66px" }}
      >
        {isExtended ? (
          <img
            src="/wordmark.png"
            className="desktop-logo"
            alt="Eclipse Logo"
            width={183}
            height={34}
            style={{ marginLeft: "14px", maxWidth: "none" }}
          />
        ) : (
          <img
            src="/eclipse-e.png"
            className="mobile-logo"
            alt="Eclipse Logo"
            width={35}
            height={34}
            style={{ marginLeft: "14px", maxWidth: "none" }}
          />
        )}
      </div>
      <ProfileAvatar />
    </header>
    </>
  );
};
