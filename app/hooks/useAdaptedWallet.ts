import { useEffect, useState } from "react";
import { Wallet } from "@dynamic-labs/sdk-react-core";
import { WalletConnectorCore } from "@dynamic-labs/wallet-connector-core";
import { AdaptedWallet, adaptViemWallet } from "@relayprotocol/relay-sdk";
import { isSolanaWallet } from "@dynamic-labs/solana";
import { adaptSolanaWallet } from "@relayprotocol/relay-svm-wallet-adapter";
import { isEthereumWallet } from "@dynamic-labs/ethereum";
import { isEclipseWallet } from "@dynamic-labs/eclipse";
import { Connection, VersionedTransaction } from "@solana/web3.js";
import { useNetwork } from "@/app/contexts/NetworkContext";
import { ECLIPSE_CHAIN_ID, signAndSendOnEclipse } from "@/lib/eclipseSend";

export const useAdaptedWallet = (
  wallet: Wallet<WalletConnectorCore.WalletConnector> | null
) => {
  const { eclipseRpc } = useNetwork();
  const [adaptedWallet, setAdaptedWallet] = useState<
    AdaptedWallet | undefined
  >();

  useEffect(() => {
    // Ignore a result that arrives after the wallet has changed again.
    let cancelled = false;
    const setResult = (result: AdaptedWallet | undefined) => {
      if (!cancelled) setAdaptedWallet(result);
    };
    const adaptWallet = async () => {
      try {
        if (wallet !== null) {
          let adaptedWallet: AdaptedWallet | undefined;
          if (isEthereumWallet(wallet)) {
            const walletClient = await wallet.getWalletClient();
            adaptedWallet = adaptViemWallet(walletClient);
          } else if (isSolanaWallet(wallet) || isEclipseWallet(wallet)) {
            // The app's SVM wallets are Dynamic Solana connectors limited to the
            // Eclipse network (see DynamicProvider), and the swap widget only lets
            // them send from Eclipse. Bind the adapter to Eclipse and use our own
            // Eclipse connection, so neither depends on the network the wallet
            // extension happens to be set to.
            const signer = await (wallet as any).getSigner();
            const connection = new Connection(eclipseRpc, "confirmed");

            adaptedWallet = adaptSolanaWallet(
              wallet.address,
              ECLIPSE_CHAIN_ID,
              connection,
              (transaction: VersionedTransaction) =>
                signAndSendOnEclipse(connection, signer, transaction, wallet.key)
            );
          }
          setResult(adaptedWallet);
        } else {
          setResult(undefined);
        }
      } catch (e) {
        console.error("Could not adapt the primary wallet for Relay", e);
        setResult(undefined);
      }
    };
    adaptWallet();
    return () => {
      cancelled = true;
    };
  }, [wallet, wallet?.address, eclipseRpc]);

  return adaptedWallet;
};
