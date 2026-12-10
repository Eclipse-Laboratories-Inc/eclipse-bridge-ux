import { useCallback, useState } from "react";
import { Abi, Address, PublicClient, WalletClient } from "viem";
import TellerWithMultiAssetSupport from "../abis/TellerWithMultiAssetSupport.json";
import { tellerAddress } from "../constants/contracts";
import { StepStatus } from "../types";

export interface BulkWithdrawParams {
  asset: Address;
  shareAmount: bigint;
  // The withdrawal reverts instead of paying out less than this.
  minimumAssets: bigint;
  // Owner of the shares; also receives the assets.
  account: Address;
}

/**
 * Redeems vault shares directly through the Teller. Nucleus is deprecated
 * and points users to bulkWithdraw, which is open to anyone and pays out at
 * the vault's rate in one transaction. No approval is needed: the Teller burns
 * the caller's own shares.
 */
export function useBulkWithdraw() {
  const [transactionState, setTransactionState] = useState<StepStatus>(StepStatus.NOT_STARTED);
  const [error, setError] = useState<string | null>(null);

  const bulkWithdraw = useCallback(
    async (
      { asset, shareAmount, minimumAssets, account }: BulkWithdrawParams,
      { publicClient, walletClient }: { publicClient: PublicClient; walletClient: WalletClient },
    ): Promise<`0x${string}`> => {
      try {
        setTransactionState(StepStatus.AWAITING_SIGNATURE);
        const { request } = await publicClient.simulateContract({
          abi: TellerWithMultiAssetSupport.abi as Abi,
          address: tellerAddress,
          functionName: "bulkWithdraw",
          args: [asset, shareAmount, minimumAssets, account],
          account,
        });
        const txHash = await walletClient.writeContract(request);

        setTransactionState(StepStatus.LOADING);
        const receipt = await publicClient.waitForTransactionReceipt({
          hash: txHash,
          timeout: 180_000,
          confirmations: 1,
          pollingInterval: 5_000,
        });
        if (receipt.status !== "success") {
          throw new Error(`Withdrawal transaction ${txHash} reverted`);
        }

        setTransactionState(StepStatus.COMPLETED);
        return txHash;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setTransactionState(StepStatus.FAILED);
        setError(message);
        throw e;
      }
    },
    [],
  );

  return { bulkWithdraw, transactionState, setTransactionState, error };
}
