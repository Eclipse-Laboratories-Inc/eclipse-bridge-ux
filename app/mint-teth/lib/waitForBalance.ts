import { PublicClient } from "viem";
import { balanceOf } from "./balanceOf";

const POLL_MS = 10_000;
// Hyperlane usually delivers within a minute; allow for a slow relayer.
const TIMEOUT_MS = 30 * 60_000;

/**
 * Waits until the user's balance of a token reaches `minimum`, e.g. until
 * tokens bridged from Eclipse have arrived on Ethereum.
 */
export async function waitForBalance({
  tokenAddress,
  userAddress,
  minimum,
  publicClient,
}: {
  tokenAddress: `0x${string}`;
  userAddress: `0x${string}`;
  minimum: bigint;
  publicClient: PublicClient;
}): Promise<void> {
  const giveUpAt = Date.now() + TIMEOUT_MS;
  for (;;) {
    try {
      const balance = await balanceOf({ tokenAddress, userAddress, publicClient });
      if (balance >= minimum) return;
    } catch (e) {
      console.error("Could not read the balance while waiting for the bridge", e);
    }
    if (Date.now() > giveUpAt) {
      throw new Error("The bridged tokens have not arrived on Ethereum yet.");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
