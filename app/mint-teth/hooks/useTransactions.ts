import { useWallets } from "@/app/hooks";
import { fetchMintActivity, MintActivityItem } from "@/lib/mintActivity";
import { useCallback, useEffect, useRef, useState } from "react";
import { boringVaultAddress } from "../constants/contracts";
import { NucleusTransaction, RawNucleusTransaction } from "../types";

/**
 * Hook to fetch the connected wallet's tETH/tUSD activity: mints and redeems read
 * from the chain (/api/mint-activity), plus old Nucleus AtomicQueue requests
 *
 * @returns An object containing:
 * - transactions: Array of NucleusTransaction objects for the connected wallet
 * - isLoading: Boolean indicating if transactions are being fetched
 * - error: Error message string if the fetch failed, null otherwise
 *
 * @remarks
 * - Fetches Nucleus requests (pending, fulfilled, cancelled) and on-chain activity
 *   separately, so one source failing still shows the other
 * - Only returns transactions matching the connected EVM wallet address
 * - Refetches when the wallet address changes or `refresh()` is called
 * - Uses NEXT_PUBLIC_NUCLEUS_API_URL for the API endpoint, defaulting to the public Nucleus API
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { transactions, isLoading, error } = useTransactions();
 *
 *   if (isLoading) return <div>Loading...</div>;
 *   if (error) return <div>Error: {error}</div>;
 *
 *   return (
 *     <div>
 *       {transactions.map(tx => (
 *         <div key={tx.id}>{tx.status}</div>
 *       ))}
 *     </div>
 *   );
 * }
 * ```
 */
// Public API; NEXT_PUBLIC_NUCLEUS_API_URL can point elsewhere.
const DEFAULT_NUCLEUS_API_URL = "https://api.nucleusearn.io/prod";

const VAULT = "teth";

export function useTransactions() {
  // Hooks
  const { evmWallet } = useWallets();

  // State
  const [transactions, setTransactions] = useState<NucleusTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped to fetch again, e.g. when the Activity tab is opened.
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  // Derived values
  const evmAddress = evmWallet?.address as `0x${string}` | undefined;

  // The list for the current address; a refresh keeps it on screen.
  const loadedForRef = useRef<string | undefined>(undefined);

  // Fetch data
  useEffect(() => {
    let cancelled = false;

    async function fetchNucleusTransactions(address: string): Promise<NucleusTransaction[]> {
      const baseUrl = (process.env.NEXT_PUBLIC_NUCLEUS_API_URL || DEFAULT_NUCLEUS_API_URL).replace(/\/+$/, "");
      const method = "unfulfilled";
      const chainId = 1;
      const statuses = ["pending", "fulfilled", "cancelled"];

      // Concatenate all transactions from all statuses, filtered by the connected wallet address
      return (
        await Promise.all(
          statuses.map(async (status) => {
            // Filter by user on the server: without it the API returns only the
            // vault's latest requests, which may not include this user's.
            const apiUrl = `${baseUrl}/${method}?vaultAddress=${boringVaultAddress}&chainId=${chainId}&status=${status}&user=${address}&limit=100`;
            const responseAsJson = await fetch(apiUrl);
            if (!responseAsJson.ok) {
              throw new Error(`Nucleus API answered ${responseAsJson.status}`);
            }
            const response = (await responseAsJson.json()).data as RawNucleusTransaction[];
            return response
              .map(convertRawTransactionToTransaction)
              .filter((tx) => tx.user.toLowerCase() === address.toLowerCase());
          }),
        )
      ).flat();
    }

    async function fetchTransactions() {
      if (!evmAddress) {
        loadedForRef.current = undefined;
        setTransactions([]);
        return;
      }
      const isRefresh = loadedForRef.current === evmAddress;
      if (!isRefresh) {
        setTransactions([]);
        setIsLoading(true);
      }
      setError(null);

      // Each source on its own: Nucleus is deprecated and its API may go away,
      // which must not hide the mints and redeems read from the chain.
      const [nucleus, onchain] = await Promise.allSettled([
        fetchNucleusTransactions(evmAddress),
        fetchMintActivity(evmAddress, VAULT),
      ]);
      if (cancelled) return;

      if (nucleus.status === "rejected") {
        console.error("Error fetching Nucleus requests:", nucleus.reason);
      }
      if (onchain.status === "rejected") {
        console.error("Error fetching mint activity:", onchain.reason);
        setError(String(onchain.reason));
      }

      const all = [
        ...(nucleus.status === "fulfilled" ? nucleus.value : []),
        ...(onchain.status === "fulfilled"
          ? onchain.value.map((item) => convertMintActivityToTransaction(item, evmAddress))
          : []),
      ].sort((a, b) => Number(b.createdTimestamp) - Number(a.createdTimestamp));

      // On a refresh where a source failed, keep what was shown rather than
      // dropping that source's rows.
      if (!isRefresh || (nucleus.status === "fulfilled" && onchain.status === "fulfilled")) {
        setTransactions(all);
      }
      loadedForRef.current = evmAddress;
      setIsLoading(false);
    }

    fetchTransactions();
    return () => {
      cancelled = true;
    };
  }, [evmAddress, refreshKey]);

  return { transactions, isLoading, error, refresh };
}

// A mint or redeem read from the chain, in the shape the Activity list shows.
function convertMintActivityToTransaction(item: MintActivityItem, user: string): NucleusTransaction {
  const isRedeem = item.kind === "redeem";
  return {
    id: 0,
    user,
    // The vault's share token is the vault itself.
    offerToken: isRedeem ? boringVaultAddress : item.asset,
    wantToken: isRedeem ? item.asset : boringVaultAddress,
    // What the user gave: shares for a redeem, the asset for a mint.
    amount: isRedeem ? (item.shares ?? "0") : item.amount,
    deadline: "0",
    atomicPrice: "0",
    createdTimestamp: String(item.timestamp),
    endingTimestamp: String(item.timestamp),
    createdLogIndex: 0,
    createdTransactionIndex: 0,
    createdBlockNumber: "0",
    endingLogIndex: 0,
    endingTransactionIndex: 0,
    endingBlockNumber: "0",
    status: "fulfilled",
    queueAddress: "",
    chainId: 1,
    offerAmountSpent: isRedeem ? (item.shares ?? "0") : item.amount,
    wantAmountRec: isRedeem ? item.amount : "0",
    createdTransactionHash: item.hash,
    endingTransactionHash: item.hash,
    onchainKind: item.kind,
  };
}

// Converts the snake case fields from the nucleus API to camel case
function convertRawTransactionToTransaction(raw: RawNucleusTransaction): NucleusTransaction {
  return {
    id: raw.id,
    user: raw.user,
    offerToken: raw.offer_token,
    wantToken: raw.want_token,
    amount: raw.amount,
    deadline: raw.deadline,
    atomicPrice: raw.atomic_price,
    createdTimestamp: raw.created_timestamp,
    endingTimestamp: raw.ending_timestamp,
    createdLogIndex: raw.created_log_index,
    createdTransactionIndex: raw.created_transaction_index,
    createdBlockNumber: raw.created_block_number,
    endingLogIndex: raw.ending_log_index,
    endingTransactionIndex: raw.ending_transaction_index,
    endingBlockNumber: raw.ending_block_number,
    status: raw.status,
    queueAddress: raw.queue_address,
    chainId: raw.chain_id,
    offerAmountSpent: raw.offer_amount_spent,
    wantAmountRec: raw.want_amount_rec,
    createdTransactionHash: raw.created_transaction_hash,
    endingTransactionHash: raw.ending_transaction_hash,
  };
}
