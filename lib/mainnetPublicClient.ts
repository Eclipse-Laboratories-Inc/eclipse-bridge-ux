import { createPublicClient, http } from "viem";
import { mainnet } from "viem/chains";

// One Ethereum client for the mint pages. Created per render, it was a new
// object each time, so every effect that depended on it ran again after each
// render and flooded the RPCs.
export const mainnetPublicClient = createPublicClient({
  chain: mainnet,
  transport: http(
    "https://empty-responsive-patron.quiknode.pro/91dfa8475605dcdec9afdc8273578c9f349774a1/",
  ),
  cacheTime: 0,
});
