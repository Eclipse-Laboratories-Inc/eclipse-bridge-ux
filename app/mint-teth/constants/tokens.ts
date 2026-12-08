import { Address } from "viem";
import { SelectOption } from "../components/EcSelect";

export const tokenAddresses: `0x${string}`[] = [
  "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
  "0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee", // weETH
  "0xbf5495efe5db9ce00f80364c8b423567e58d2110", // ezETH
  "0x9Ba021B0a9b958B5E75cE9f6dff97C7eE52cb3E6", // apxETH
  "0xFAe103DC9cf190eD75350761e95403b7b8aFa6c0", // rswETH
  "0xD9A442856C234a39a81a089C06451EBAa4306a72", // pufETh
];

export const tokenOptions: SelectOption[] = [
  { value: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", label: "WETH", imageSrc: "/token-weth.svg" },
  { value: "0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee", label: "weETH", imageSrc: "/token-weeth.svg" },
  /*
  { value: "0xbf5495efe5db9ce00f80364c8b423567e58d2110", label: "ezETH", imageSrc: "/token-ezeth.svg" },
  { value: "0x9Ba021B0a9b958B5E75cE9f6dff97C7eE52cb3E6", label: "apxETH", imageSrc: "/token-apxeth.svg" },
  { value: "0xFAe103DC9cf190eD75350761e95403b7b8aFa6c0", label: "rswETH", imageSrc: "/token-rsweth.svg" },
  { value: "0xD9A442856C234a39a81a089C06451EBAa4306a72", label: "pufETH", imageSrc: "/token-pufeth.svg" },
  */
];

// Redeem pays out through Teller.bulkWithdraw, which can only pay what the vault
// holds. The vault keeps its liquidity in WETH (it held 0.73 weETH against
// ~276 weETH worth of shares in December 2026), so WETH is the only option.
export const redeemTokenOptions: SelectOption[] = tokenOptions.filter(
  (token) => token.label === "WETH",
);

// Every asset that could ever be minted with, for naming past mints in Activity.
// Minting with the last four was turned off, but their history remains.
export const activityTokenOptions: SelectOption[] = [
  ...tokenOptions,
  { value: "0xbf5495efe5db9ce00f80364c8b423567e58d2110", label: "ezETH", imageSrc: "/token-ezeth.svg" },
  { value: "0x9Ba021B0a9b958B5E75cE9f6dff97C7eE52cb3E6", label: "apxETH", imageSrc: "/token-apxeth.svg" },
  { value: "0xFAe103DC9cf190eD75350761e95403b7b8aFa6c0", label: "rswETH", imageSrc: "/token-rsweth.svg" },
  { value: "0xD9A442856C234a39a81a089C06451EBAa4306a72", label: "pufETH", imageSrc: "/token-pufeth.svg" },
];

export const chainOptions: SelectOption[] = [
  { value: "eclipse", label: "Eclipse", imageSrc: "/eclipse.png" },
  { value: "ethereum", label: "Ethereum", imageSrc: "/eth.png" },
];

// tETH token address on Eclipse
export const tethSvmTokenAddress = "GU7NS9xCwgNPiAdJ69iusFrRfawjDDPjeMBovhV1d4kn";
export const tethEvmTokenAddress = "0x19e099B7aEd41FA52718D780dDA74678113C0b32";
