import { ECLIPSE_CHAIN_ID } from "@/lib/eclipseSend";

// USD price of an Eclipse token, from Relay through our proxy. Orca's Eclipse
// price API (pools-api-eclipse.mainnet.orca.so) no longer resolves.
export async function fetchTokenPrice(mint: string): Promise<number> {
  const params = new URLSearchParams({ address: mint, chainId: String(ECLIPSE_CHAIN_ID) });
  const response = await fetch(`/api/relay/currencies/token/price/v2?${params}`);
  if (!response.ok) {
    throw new Error(`Price request for ${mint} failed with ${response.status}`);
  }

  const price = Number((await response.json())?.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`No price for ${mint}`);
  }
  return price;
}
