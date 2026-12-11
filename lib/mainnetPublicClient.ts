import { createPublicClient, http } from "viem";
import { mainnet } from "viem/chains";

// Ethereum mainnet RPC, also used server-side by /api/ethereum-data.
export const MAINNET_RPC_URL =
  "https://empty-responsive-patron.quiknode.pro/91dfa8475605dcdec9afdc8273578c9f349774a1/";

// One Ethereum client for the mint pages. Created per render, it was a new
// object each time, so every effect that depended on it ran again after each
// render and flooded the RPCs.
export const mainnetPublicClient = createPublicClient({
  chain: mainnet,
  transport: http(MAINNET_RPC_URL),
  cacheTime: 0,
});
