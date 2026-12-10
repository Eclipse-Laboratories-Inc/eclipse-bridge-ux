import type { Token, TokenAmount, WarpCore } from "@hyperlane-xyz/sdk";

// Hyperlane quotes the Eclipse → Ethereum gas payment by simulating a
// transaction, and the simulation needs a fee payer that holds some ETH on
// Eclipse. The quote does not depend on who pays, so when no wallet is
// connected, or the wallet is empty, the quote is simulated with the Gas
// Station's Octane fee payer instead, which Eclipse keeps funded. Nothing is
// signed or sent from it.
const FALLBACK_QUOTE_PAYER = "GasssK1zRZJ378zkkTuqP7J8ExwmYMaHsXtxNuDoXkne";

export async function quoteBridgeFeeToEthereum(
  warpCore: WarpCore,
  originToken: Token,
  sender?: string,
): Promise<TokenAmount> {
  const payers = sender ? [sender, FALLBACK_QUOTE_PAYER] : [FALLBACK_QUOTE_PAYER];
  let lastError: unknown;
  for (const payer of payers) {
    try {
      return await warpCore.getInterchainTransferFee({
        originToken,
        destination: "ethereum",
        sender: payer,
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
