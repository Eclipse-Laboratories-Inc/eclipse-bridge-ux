import { useWallets } from "@/app/hooks";
import { quoteBridgeFeeToEthereum } from "@/lib/hyperlaneFee";
import { signAndSendOnEclipse } from "@/lib/eclipseSend";
import { SolanaWalletConnector } from "@dynamic-labs/solana";
import { ProviderType } from "@hyperlane-xyz/sdk";
import { Connection } from "@solana/web3.js";
import { useCallback, useEffect, useState } from "react";
import { warpCore } from "../lib/warpcore";
import { StepStatus } from "../types";

export function useTokenTransfer() {
  const [transactionState, setTransactionState] = useState<StepStatus>(
    StepStatus.NOT_STARTED,
  );
  const [error, setError] = useState<string | null>(null);
  const { evmWallet, solWallet } = useWallets();
  const [interchainTransferFee, setInterchainTransferFee] = useState<bigint>(
    BigInt(0),
  );

  useEffect(() => {
    async function fetchFee() {
      try {
        const originToken = warpCore.tokens.find(
          (token) =>
            token.chainName === "eclipsemainnet" && token.symbol === "tUSD",
        );
        if (!originToken) {
          return;
        }
        const fee = await quoteBridgeFeeToEthereum(
          warpCore,
          originToken,
          solWallet?.address,
        ); // 9 decimals
        setInterchainTransferFee(fee.amount * BigInt(1e9));
      } catch (error) {
        // Thrown from an effect, this would only surface as an unhandled rejection.
        console.error("Error fetching interchain transfer fee:", error);
      }
    }
    fetchFee();
  }, [solWallet?.address]);

  const triggerTransactions = useCallback(
    async (amount: string) => {
      if (!solWallet || !evmWallet) {
        throw new Error("Connect both your Eclipse and Ethereum wallets to bridge.");
      }

      setTransactionState(StepStatus.AWAITING_SIGNATURE);
      try {
        const connection = new Connection(
          process.env.NEXT_PUBLIC_ECLIPSE_RPC || "",
        );

        // Define paramaters
        const destination = "ethereum";
        const recipient = evmWallet.address;
        const originToken = warpCore.tokens[0];
        const sender = solWallet.address;
        const originTokenAmount = originToken.amount(amount);

        const fee = await quoteBridgeFeeToEthereum(
          warpCore,
          originToken,
          sender,
        ); // 9 decimals
        setInterchainTransferFee(fee.amount * BigInt(1e9));

        // Get transactions
        const txs = await warpCore.getTransferRemoteTxs({
          originTokenAmount,
          destination,
          sender,
          recipient,
          interchainFee: fee,
        });

        // Send transactions
        for (const tx of txs) {
          if (tx.type === ProviderType.SolanaWeb3) {
            // Sign and send Solana transaction
            const signer = await (
              solWallet?.connector as SolanaWalletConnector
            ).getSigner();
            if (!signer) {
              throw new Error("Could not get a signer for the Eclipse wallet.");
            }
            // Moves Backpack and Nightly to Eclipse first, refuses a signature
            // made for another network, and sends through our Eclipse RPC.
            const { signature } = await signAndSendOnEclipse(
              connection,
              signer,
              tx.transaction,
              solWallet?.key,
            );
            await connection.confirmTransaction(signature, "confirmed");
          }
        }
        setTransactionState(StepStatus.COMPLETED);
      } catch (e) {
        const error = e as Error;
        console.error("Error during transfer:", error);
        setError(error.message);
        setTransactionState(StepStatus.FAILED);
        throw e;
      }
    },
    [evmWallet, solWallet],
  );

  return {
    triggerTransactions,
    transactionState,
    error,
    setTransactionState,
    interchainTransferFee,
  };
}
