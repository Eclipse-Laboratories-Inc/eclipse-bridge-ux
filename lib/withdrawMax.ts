import { MAINNET_PROGRAM_MIN_WITHDRAWAL } from "@/app/components/constants";

const LAMPORTS_PER_ETH = 1_000_000_000;

// What must stay in the Eclipse wallet, in lamports. Besides the 50 lamport
// network fee, Eclipse rejects a transaction that leaves the payer with less
// than the rent-exempt minimum (8,704), and a bridge withdrawal also pays rent
// for its receipt account. Simulated on mainnet, the smallest leftovers that
// work are 25,686 (bridge) and 8,754 (Instant); the rest is margin.
const BRIDGE_RESERVE_LAMPORTS = 40_000;
const INSTANT_RESERVE_LAMPORTS = 20_000;

/**
 * The most ETH this Eclipse balance can withdraw, rounded down to 6 decimals.
 * On mainnet, amounts below the program's minimum go through Instant, which
 * needs less left behind.
 */
export function maxWithdrawalEth(balanceLamports: number, isMainnet: boolean): number {
  const minBridge = MAINNET_PROGRAM_MIN_WITHDRAWAL * LAMPORTS_PER_ETH;
  let max = balanceLamports - BRIDGE_RESERVE_LAMPORTS;
  if (isMainnet && max < minBridge) {
    // Stay below the minimum, so the amount is still sent to Instant.
    max = Math.min(balanceLamports - INSTANT_RESERVE_LAMPORTS, minBridge - 1);
  }
  return Math.max(Math.floor(max / 1000), 0) / 1_000_000;
}
