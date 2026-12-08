import { Connection, VersionedTransaction } from "@solana/web3.js";

export const ECLIPSE_CHAIN_ID = 9286185;

export const WRONG_NETWORK_MESSAGE =
  "Your wallet tried to use a different network. Switch your wallet to Eclipse and try again. Nothing was sent.";

type TransactionSigner = {
  signTransaction<T extends VersionedTransaction>(transaction: T): Promise<T>;
};

// A wallet that is set to Solana may sign against a Solana blockhash, or fail to
// find our Eclipse one. Either way the transaction must not go anywhere.
function isWrongNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /blockhash not found/i.test(message);
}

/**
 * Has the wallet sign `transaction` and submits it through `connection`, an Eclipse RPC.
 *
 * Wallet extensions submit `signAndSendTransaction` on whatever network they are set to,
 * so a wallet left on Solana sends an Eclipse deposit to Relay on Solana, where it fails
 * with DEPOSIT_CHAIN_MISMATCH. Signing here and sending ourselves means the transaction
 * either lands on Eclipse or is never sent.
 */
export async function signAndSendOnEclipse(
  connection: Connection,
  signer: TransactionSigner,
  transaction: VersionedTransaction,
): Promise<{ signature: string }> {
  const blockhash = transaction.message.recentBlockhash;

  let signed: VersionedTransaction;
  try {
    signed = await signer.signTransaction(transaction);
  } catch (error) {
    if (isWrongNetworkError(error)) throw new Error(WRONG_NETWORK_MESSAGE);
    throw error;
  }
  // A wallet that swaps in its own network's blockhash signed for that network.
  if (signed.message.recentBlockhash !== blockhash) {
    throw new Error(WRONG_NETWORK_MESSAGE);
  }

  try {
    const signature = await connection.sendRawTransaction(signed.serialize(), {
      preflightCommitment: "confirmed",
      maxRetries: 3,
    });
    return { signature };
  } catch (error) {
    if (isWrongNetworkError(error)) throw new Error(WRONG_NETWORK_MESSAGE);
    throw error;
  }
}
