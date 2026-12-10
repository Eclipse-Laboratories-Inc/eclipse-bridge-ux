// A tETH / tUSD mint or redeem on Ethereum, as /api/mint-activity returns it.
export type MintActivityItem = {
  kind: "mint" | "redeem";
  hash: string;
  timestamp: number; // seconds
  // mint: the asset deposited; redeem: the asset received
  asset: string;
  // mint: amount deposited; redeem: amount received (both in asset units)
  amount: string;
  // redeem only: shares burned
  shares?: string;
};

export async function fetchMintActivity(
  address: string,
  vault: "teth" | "tusd",
): Promise<MintActivityItem[]> {
  const response = await fetch(
    `/api/mint-activity?${new URLSearchParams({ address, vault })}`,
  );
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message || `mint-activity answered ${response.status}`);
  }
  return data;
}
