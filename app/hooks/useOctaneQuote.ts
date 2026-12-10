"use client";
import { useEffect, useState } from "react";
import { createOctaneSwapTransaction } from "@/lib/octaneUtils";

// Octane builds the swap and quotes it in one call. The Gas Station shows that
// quote, and Get Gas sends the very transaction that was quoted, so the user
// signs exactly what they were shown.
// A blockhash on Eclipse lasts about 50 s (~150 blocks), and the user still
// needs time to approve in their wallet.
export const QUOTE_MAX_AGE_MS = 20_000;
const DEBOUNCE_MS = 500;
const REFRESH_MS = 12_000;
// Octane refuses a second build for the same user and token within 3 s.
const SAME_MINT_WAIT_MS = 3_100;
const MAX_ATTEMPTS = 3;

export type OctaneQuote = {
  key: string;
  // base58, already signed by Octane's fee payer
  transaction: string;
  // ETH the user ends up with
  ethOut: number;
  // the least ETH the swap accepts before it fails (slippage limit)
  minEthOut: number;
  builtAt: number;
};

export type OctaneQuoteState =
  | { status: "idle" }
  | { status: "loading"; key: string }
  | { status: "ready"; quote: OctaneQuote }
  | { status: "error"; key: string };

export const octaneQuoteKey = (user: string, mint: string, amount: number) =>
  `${user}|${mint}|${amount}`;

// Octane sends amounts as hex strings, in lamports (9 decimals).
const hexLamportsToEth = (hex: string) => Number(BigInt(`0x${hex}`)) / 1e9;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchQuote(
  user: string,
  mint: string,
  amount: number,
): Promise<OctaneQuote> {
  for (let attempt = 1; ; attempt++) {
    const data = await createOctaneSwapTransaction(user, mint, amount);
    if (data?.status === "ok" && data.transaction && data.quote) {
      return {
        key: octaneQuoteKey(user, mint, amount),
        transaction: data.transaction,
        ethOut: hexLamportsToEth(data.quote.estimatedAmountOut),
        minEthOut: hexLamportsToEth(data.quote.otherAmountThreshold),
        builtAt: Date.now(),
      };
    }
    const message: string = data?.message ?? "";
    if (!message.includes("Too many requests") || attempt >= MAX_ATTEMPTS) {
      throw new Error(message || "Octane could not build the swap");
    }
    await sleep(SAME_MINT_WAIT_MS);
  }
}

// amount is in the paying token's smallest units.
export function useOctaneQuote(
  user: string | undefined,
  mint: string,
  amount: number,
  enabled: boolean,
): OctaneQuoteState {
  const [state, setState] = useState<OctaneQuoteState>({ status: "idle" });

  useEffect(() => {
    if (!enabled || !user || !(amount > 0)) {
      setState({ status: "idle" });
      return;
    }

    const key = octaneQuoteKey(user, mint, amount);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const load = async (showLoading: boolean) => {
      if (showLoading) setState({ status: "loading", key });
      try {
        const quote = await fetchQuote(user, mint, amount);
        if (!cancelled) setState({ status: "ready", quote });
      } catch (e) {
        console.error("Could not get a Gas Station quote", e);
        if (!cancelled) setState({ status: "error", key });
      }
      // Keep the quote, and the transaction behind it, fresh.
      if (!cancelled) timer = setTimeout(() => load(false), REFRESH_MS);
    };

    setState({ status: "loading", key });
    timer = setTimeout(() => load(true), DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, mint, amount, enabled]);

  return state;
}
