import type { ReactNode } from "react";
import {
  BridgeIcon,
  ReclaimIcon,
  TethIcon,
  ScanIcon,
  GasStationIcon,
  EcosystemIcon,
  TusdIcon,
} from "@/app/components/icons";
import { composeEclipsescanUrl } from "@/app/contexts/NetworkContext";
import { ECLIPSESCAN_URL } from "@/app/components/constants";
import { Options } from "@/lib/networkUtils";
import { toKebabCase } from "@/lib/stringUtils";

// The app's pages and links, shared by the desktop sidebar and the phone menu.
export const NAV_ITEMS: { name: string; icon: ReactNode }[] = [
  { name: "Bridge", icon: <BridgeIcon /> },
  { name: "Reclaim", icon: <ReclaimIcon /> },
  { name: "Gas Station", icon: <GasStationIcon /> },
  { name: "Mint tETH", icon: <TethIcon /> },
  { name: "Mint tUSD", icon: <TusdIcon /> },
  { name: "Eclipsescan", icon: <ScanIcon /> },
  { name: "Ecosystem", icon: <EcosystemIcon /> },
];

export function navHref(name: string, selectedOption: Options): string {
  const href = toKebabCase(name);
  if (href === "eclipsescan") return composeEclipsescanUrl(selectedOption, "/", ECLIPSESCAN_URL);
  if (href === "ecosystem") return "https://www.eclipse.xyz/ecosystem";
  return href;
}

export function isExternalHref(href: string): boolean {
  return href.includes("https");
}

export function isCurrentPage(pathName: string, name: string): boolean {
  // The home page is the bridge.
  const page = pathName === "/" ? "bridge" : pathName.slice(1);
  return page === toKebabCase(name);
}
