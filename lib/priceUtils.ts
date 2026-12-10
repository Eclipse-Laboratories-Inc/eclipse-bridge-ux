import { parseAbi } from "viem";
import { ECLIPSE_CHAIN_ID } from "@/lib/eclipseSend";
import { mainnetPublicClient } from "@/lib/mainnetPublicClient";

// Relay's chain id for Solana, and its address for (wrapped) SOL there.
const SOLANA_CHAIN_ID = 792703809;
const SOLANA_SOL_ADDRESS = "So11111111111111111111111111111111111111112";

// tETH's accountant on Ethereum: getRate() is how much WETH one tETH is worth (18 decimals).
const TETH_ACCOUNTANT = "0x8c1902A5996978F2628558DD93d309F7e3926dfD";
const accountantAbi = parseAbi(["function getRate() view returns (uint256)"]);

// USD price of a token, from Relay through our proxy. Orca's Eclipse price API
// (pools-api-eclipse.mainnet.orca.so) no longer resolves.
export async function fetchTokenPrice(
  address: string,
  chainId: number = ECLIPSE_CHAIN_ID,
): Promise<number> {
  const params = new URLSearchParams({ address, chainId: String(chainId) });
  const response = await fetch(`/api/relay/currencies/token/price/v2?${params}`);
  if (!response.ok) {
    throw new Error(`Price request for ${address} on ${chainId} failed with ${response.status}`);
  }

  const price = Number((await response.json())?.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`No price for ${address} on ${chainId}`);
  }
  return price;
}

// Relay has no price for SOL on Eclipse ("Could not get price"). It is bridged
// SOL, so use SOL's price on Solana.
export function fetchSolPrice(): Promise<number> {
  return fetchTokenPrice(SOLANA_SOL_ADDRESS, SOLANA_CHAIN_ID);
}

// Relay has no price for tETH on Eclipse, and its tETH price on Ethereum does
// not follow the vault's rate. tETH is worth getRate() WETH, so price it from ETH.
export async function fetchTethPrice(ethPrice: number): Promise<number> {
  const rate = await mainnetPublicClient.readContract({
    address: TETH_ACCOUNTANT,
    abi: accountantAbi,
    functionName: "getRate",
  });
  const price = (Number(rate) / 1e18) * ethPrice;
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`No tETH price (rate ${rate})`);
  }
  return price;
}
