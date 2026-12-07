// Estimates the fee the withdraw relayer charges for a native bridge withdrawal.
//
// Mirrors syzygy's `estimate_authorize_withdraw_fees` (crates/eclipse_bridge_lib/src/ethereum/abi.rs):
//   fee_wei = CANONICAL_BRIDGE_AUTHORIZE_WITHDRAW_GAS_AMOUNT * gas_price * 12 / 10
// The relayer sets the real fee when it authorizes the withdrawal on Ethereum, and the
// contract deducts it from the amount on claim. The relayer errors any withdrawal whose
// amount is below its fee. Keep these numbers in step with syzygy.
export const RELAYER_AUTHORIZE_WITHDRAW_GAS = 106_800;
export const RELAYER_FEE_MULTIPLIER = 1.2;

/** Estimated relayer fee in ETH, from the current Ethereum gas price in gwei. */
export function estimateRelayerFeeEth(gasPriceGwei: number): number {
  return (RELAYER_AUTHORIZE_WITHDRAW_GAS * gasPriceGwei * RELAYER_FEE_MULTIPLIER) / 1e9;
}

/** Estimated ETH received on Ethereum after the relayer fee; 0 or less means the relayer rejects it. */
export function estimateReceiveEth(amountEth: number, gasPriceGwei: number): number {
  return amountEth - estimateRelayerFeeEth(gasPriceGwei);
}

/** Whether the estimated relayer fee uses up the whole amount, so the withdrawal cannot go through. */
export function isBelowRelayerFee(amountEth: number, gasPriceGwei: number): boolean {
  return estimateReceiveEth(amountEth, gasPriceGwei) <= 0;
}

/** Converts a wei value from the withdraw API (hex or decimal string, or lossless number) to ETH; null if unreadable. */
export function weiToEth(value: unknown): number | null {
  try {
    return Number(BigInt(String(value))) / 1e18;
  } catch {
    return null;
  }
}

/** Formats an ETH amount with up to 6 decimals, without trailing zeros; tiny amounts keep 2 significant digits. */
export function formatEth(amountEth: number): string {
  if (amountEth > 0 && amountEth < 0.000001) {
    return amountEth.toLocaleString("en-US", {
      maximumSignificantDigits: 2,
      maximumFractionDigits: 18,
    });
  }
  return amountEth.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 6,
  });
}
