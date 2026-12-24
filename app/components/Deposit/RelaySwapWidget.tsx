"use client";
import React, { useEffect, useRef } from "react";
import { useState } from "react";
import classNames from "classnames";

import "./styles.css";
import {
  SwapWidget,
  Token,
  useRelayClient,
} from "@relayprotocol/relay-kit-ui";
import { useDynamicContext } from "@dynamic-labs/sdk-react-core";
import { useLinkedWallets } from "@/app/hooks/useLinkedWallets";
import { useOnLinkNewWallet } from "@/app/hooks/useOnLinkNewWallet";
import { useOnSetPrimaryWallet } from "@/app/hooks/useOnSetPrimaryWallet";
import { useAdaptedWallet } from "@/app/hooks/useAdaptedWallet";
import { useNetwork } from "@/app/contexts/NetworkContext";

const ECLIPSE_CHAIN_ID = 9286185;

const ETHEREUM_ETH: Token = {
  address: "0x0000000000000000000000000000000000000000",
  chainId: 1,
  symbol: "ETH",
  name: "ETH",
  decimals: 18,
  logoURI: "https://assets.relay.link/icons/currencies/eth.png",
};

const ECLIPSE_ETH: Token = {
  address: "11111111111111111111111111111111",
  chainId: ECLIPSE_CHAIN_ID,
  symbol: "ETH",
  name: "ETH",
  decimals: 9,
  logoURI: "https://assets.relay.link/icons/currencies/eth.png",
};

type Direction = "deposit" | "withdraw" | "swap";

// lockChainId keeps Eclipse on at least one side, so the side it is on
// gives the direction, whichever control (ours or Relay's arrow) set it.
function directionOf(from?: Token, to?: Token): Direction | null {
  const fromEclipse = from?.chainId === ECLIPSE_CHAIN_ID;
  const toEclipse = to?.chainId === ECLIPSE_CHAIN_ID;
  if (fromEclipse && toEclipse) return "swap";
  if (toEclipse) return "deposit";
  if (fromEclipse) return "withdraw";
  return null;
}

export interface RelaySwapWidgetContentProps {
  /** Open on withdrawing this much ETH from Eclipse to Ethereum. */
  withdrawAmount?: string;
}

export const RelaySwapWidget: React.FC<RelaySwapWidgetContentProps> = ({
  withdrawAmount,
}) => {
  const { setShowAuthFlow, primaryWallet } = useDynamicContext();
  const { linkedWallets, wallets } = useLinkedWallets();
  const onLinkNewWallet = useOnLinkNewWallet();
  const onSetPrimaryWallet = useOnSetPrimaryWallet(wallets);
  const wallet = useAdaptedWallet(primaryWallet);
  const relayClient = useRelayClient();
  const { canDeposit } = useNetwork();

  const [fromToken, setFromToken] = useState<Token | undefined>(
    withdrawAmount ? ECLIPSE_ETH : ETHEREUM_ETH,
  );
  const [toToken, setToToken] = useState<Token | undefined>(
    withdrawAmount ? ETHEREUM_ETH : ECLIPSE_ETH,
  );
  const direction = directionOf(fromToken, toToken);

  // While deposits are disabled (the shutdown), open on withdraw. canDeposit
  // is null until the check returns, so this waits for it, runs once, and
  // leaves the tokens alone if the user has already changed them.
  const defaultApplied = useRef(false);
  useEffect(() => {
    if (defaultApplied.current || canDeposit === null) return;
    defaultApplied.current = true;
    if (canDeposit === false && fromToken === ETHEREUM_ETH && toToken === ECLIPSE_ETH) {
      setFromToken(ECLIPSE_ETH);
      setToToken(ETHEREUM_ETH);
    }
  }, [canDeposit, fromToken, toToken]);

  function selectDirection(target: "deposit" | "withdraw") {
    if (direction === target) return;
    // From the other direction, flip the sides so the user's chain and token
    // choices carry over, as Relay's own arrow does. From a swap within
    // Eclipse, or with a side still empty, start from ETH on Ethereum.
    if (direction && direction !== "swap" && fromToken && toToken) {
      setFromToken(toToken);
      setToToken(fromToken);
    } else if (target === "withdraw") {
      setFromToken(ECLIPSE_ETH);
      setToToken(ETHEREUM_ETH);
    } else {
      setFromToken(ETHEREUM_ETH);
      setToToken(ECLIPSE_ETH);
    }
  }

  const chainName = (chainId: number) =>
    relayClient?.chains.find((chain) => chain.id === chainId)?.displayName ??
    (chainId === ECLIPSE_CHAIN_ID ? "Eclipse" : chainId === 1 ? "Ethereum" : `Chain ${chainId}`);

  let route: string | null = null;
  if (direction === "swap") {
    route = "Swap within Eclipse";
  } else if (fromToken && toToken) {
    route = `${chainName(fromToken.chainId)} → ${chainName(toToken.chainId)}`;
  }

  return (
    <>
      <div className="direction-tabs" role="group" aria-label="Direction">
        {(
          [
            ["deposit", "Deposit to Eclipse"],
            ["withdraw", "Withdraw from Eclipse"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={direction === value}
            className={classNames(direction === value ? "active" : "inactive")}
            onClick={() => selectDirection(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {route && <div className="direction-route">{route}</div>}
      <SwapWidget
        onConnectWallet={() => setShowAuthFlow(true)}
        lockChainId={ECLIPSE_CHAIN_ID}
        defaultAmount={withdrawAmount}
        fromToken={fromToken}
        setFromToken={setFromToken}
        toToken={toToken}
        setToToken={setToToken}
        wallet={wallet}
        supportedWalletVMs={["evm", "svm", "bvm"]}
        multiWalletSupportEnabled={true}
        linkedWallets={linkedWallets}
        onLinkNewWallet={(params) => {
          return onLinkNewWallet(params);
        }}
        onSetPrimaryWallet={onSetPrimaryWallet}
      />
    </>
  );
};
