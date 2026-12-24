"use client";
import React, { useContext, useEffect, useState } from "react";

import "./styles.css";
import "react-loading-skeleton/dist/skeleton.css";

import TransferArrow from "../icons/transferArrow";

import {
  DynamicConnectButton,
  useDynamicContext,
  useRpcProviders,
} from "@dynamic-labs/sdk-react-core";

import { mainnet, sepolia } from "viem/chains";
import {
  createPublicClient,
  formatEther,
  http,
  parseEther,
  WalletClient,
} from "viem";
import { Transport, Chain, Account } from "viem";
import {
  estimateMaxPriorityFeePerGas,
  getBalance,
  getGasPrice,
} from "viem/actions";
import { useNetwork } from "@/app/contexts/NetworkContext";
import ExtendedDetails from "../ExtendedDetails";
import { getWalletBalance } from "@/lib/solanaUtils";

import { solanaToBytes32 } from "@/lib/solanaUtils";
import { generateTxObjectForDetails } from "@/lib/activityUtils";

import { TransactionDetails } from "../TransactionDetails";
import { WithdrawDetails } from "../WithdrawDetails";
import { useTransaction } from "../TransactionPool";
import { NetworkBox } from "./NetworkBox";
import { useThirdpartyBridgeModalContext } from "../ThirdpartyBridgeModal/ThirdpartyBridgeModalContext";
import {
  CONTRACT_ABI,
  DEPOSIT_TX_GAS_LIMIT,
  MAINNET_PROGRAM_MIN_WITHDRAWAL,
  MIN_DEPOSIT_AMOUNT,
  MIN_INSTANT_WITHDRAWAL,
  MIN_WITHDRAWAL_AMOUNT,
  WITHDRAW_TX_FEE,
} from "../constants";
import { isBelowRelayerFee } from "@/lib/withdrawFees";
import { maxWithdrawalEth } from "@/lib/withdrawMax";
import { useWallets } from "@/app/hooks/useWallets";
import { Options } from "@/lib/networkUtils";
import { EthereumDataContext } from "@/app/context";
import { evmProvidersSelector } from "@dynamic-labs/ethereum-core";

export interface DepositContentProps {
  modalStuff: [boolean, React.Dispatch<React.SetStateAction<boolean>>];
  amountEther: number | string | undefined;
  setAmountEther: React.Dispatch<
    React.SetStateAction<number | undefined | string>
  >;
  /** Opens the Instant tab, set to withdraw this much ETH from Eclipse. */
  onInstantWithdraw: (amount: string) => void;
}

enum Action {
  Deposit = "Deposit",
  Withdraw = "Withdraw",
}

export const DepositContent: React.FC<DepositContentProps> = ({
  modalStuff,
  amountEther,
  setAmountEther,
  onInstantWithdraw,
}) => {
  const [walletClient, setWalletClient] = useState<WalletClient<
    Transport,
    Chain,
    Account
  > | null>(null);
  const { isThirdpartyBridgeModalOpen } = useThirdpartyBridgeModalContext();
  const [gasPrice, ethPrice, blockNumber] = useContext(EthereumDataContext) ?? [
    null,
    null,
    null,
  ];
  const { selectedOption, contractAddress, eclipseRpc, canDeposit } = useNetwork();
  const [balanceEther, setAmountBalanceEther] = useState<number>(-1);
  // Exact, unlike balanceEther, which is cut to 4 decimals for display.
  const [eclipseLamports, setEclipseLamports] = useState<number | null>(null);
  const [isEvmDisconnected, setIsEvmDisconnected] = useState(false);
  const [isSolDisconnected, setIsSolDisconnected] = useState(false);
  const [currentTx, setCurrentTx] = useState<any>(null);
  const [ethTxStatus, setEthTxStatus] = useState("");
  const [isModalOpen, setIsModalOpen] = modalStuff;
  const [isWithdrawFlowOpen, setIsWithdrawFlowOpen] = modalStuff;
  const [client, setClient] = useState<any>(null);
  const [provider, setProvider] = useState<any>(null);
  const [gasPriceWei, setGasPriceWei] = useState<bigint>();
  const [maxPriorityFeePerGasWei, setMaxPriorityFeePerGasWei] =
    useState<bigint>();

  const { handleUnlinkWallet } = useDynamicContext();
  const evmRpcProvider = useRpcProviders(evmProvidersSelector);
  const { addNewDeposit } = useTransaction();

  const { userWallets, evmWallet, solWallet } = useWallets();
  const isMainnet = selectedOption === Options.Mainnet;

  const [action, setAction] = useState<Action>(Action.Deposit);
  const MIN_ACTION_AMOUNT =
    action === Action.Deposit
      ? MIN_DEPOSIT_AMOUNT
      : isMainnet
        ? MIN_INSTANT_WITHDRAWAL
        : MIN_WITHDRAWAL_AMOUNT;
  const isDepositDisabled = action === Action.Deposit && canDeposit !== true;
  const maxWithdrawal =
    eclipseLamports === null
      ? undefined
      : maxWithdrawalEth(eclipseLamports, isMainnet);
  const isOverBalance =
    parseFloat(amountEther as string) >
    (action === Action.Withdraw ? maxWithdrawal ?? balanceEther : balanceEther);
  // Too small for the mainnet program, but Instant takes it.
  const isInstantOnly =
    action === Action.Withdraw &&
    isMainnet &&
    parseFloat(amountEther as string) >= MIN_INSTANT_WITHDRAWAL &&
    parseFloat(amountEther as string) < MAINNET_PROGRAM_MIN_WITHDRAWAL;
  // The relayer errors a withdrawal whose amount does not cover its fee.
  const isBelowWithdrawFee =
    action === Action.Withdraw &&
    !isInstantOnly &&
    !!gasPrice &&
    !!amountEther &&
    isBelowRelayerFee(parseFloat(amountEther as string), gasPrice);

  function switchAction() {
    setAmountEther("");
    setAmountBalanceEther(-1);
    setEclipseLamports(null);
    setAction(action === Action.Deposit ? Action.Withdraw : Action.Deposit);
  }

  useEffect(() => {
    const cid = isMainnet ? 1 : 11155111;
    const lprovider = evmRpcProvider.getProviderByChainId(cid);
    setProvider(lprovider);
  }, [evmWallet?.chain, isMainnet]);

  useEffect(() => {
    const isMainnet = selectedOption === Options.Mainnet;
    // switch to selected network
    const cid = isMainnet ? 1 : 11155111;
    if (evmWallet?.connector.supportsNetworkSwitching()) {
      evmWallet?.connector.switchNetwork({ networkChainId: cid });
    }

    const mclient = createPublicClient({
      chain: isMainnet ? mainnet : sepolia,
      transport: isMainnet
        ? http(
            "https://empty-responsive-patron.quiknode.pro/91dfa8475605dcdec9afdc8273578c9f349774a1/",
          )
        : http("https://ethereum-sepolia-rpc.publicnode.com"),
      cacheTime: 0,
    });
    setClient(mclient);

    Promise.all([
      getGasPrice(mclient),
      estimateMaxPriorityFeePerGas(mclient),
    ]).then(([gp, mpf]) => {
      setGasPriceWei(gp);
      setMaxPriorityFeePerGasWei(mpf);
    });
  }, [selectedOption, evmWallet]);

  useEffect(() => {
    let lWalletClient =
      //@ts-ignore
      evmWallet?.connector.getWalletClient<
        WalletClient<Transport, Chain, Account>
      >();
    lWalletClient && (lWalletClient.cacheTime = 0);
    setWalletClient(lWalletClient ?? null);
  }, [evmWallet?.connector]);

  useEffect(() => {
    if (!evmWallet) {
      setAmountBalanceEther(-1);
    }
  }, [evmWallet]);

  useEffect(() => {
    // a fetch started for the other tab must not overwrite this tab's balance
    let cancelled = false;
    // if action is withdraw fetch eclipse balance
    const fetchEclipse = async () => {
      const balance = await getWalletBalance(
        solWallet?.address || "",
        eclipseRpc,
      );
      // Whole lamports: BigInt throws on the fractions that float math leaves
      // in small balances.
      const lamports = Math.round(balance * 10 ** 9);
      if (!cancelled) setEclipseLamports(lamports);
      const balanceAsEther = formatEther(BigInt(lamports) * BigInt(10 ** 9));
      const formattedEtherBalance = balanceAsEther.includes(".")
        ? balanceAsEther.slice(0, balanceAsEther.indexOf(".") + 5)
        : balanceAsEther;
      const balanceEther = parseFloat(formattedEtherBalance);
      !cancelled && setAmountBalanceEther(balanceEther);
      return;
    };
    if (action === Action.Withdraw) {
      fetchEclipse();
      return () => {
        cancelled = true;
      };
    }
    userWallets.forEach(async (wallet) => {
      if (!wallet) return;
      // ignore this for sepolia
      if (
        (!provider && process.env.NEXT_PUBLIC_CURRENT_CHAIN === "mainnet") ||
        !(wallet.chain == "EVM")
      )
        return;
      const balance = await getBalance(client, {
        //@ts-ignore
        address: wallet.address,
      });

      const balanceAsEther = formatEther(balance);
      const formattedEtherBalance = balanceAsEther.includes(".")
        ? balanceAsEther.slice(0, balanceAsEther.indexOf(".") + 5)
        : balanceAsEther;
      const balanceEther = parseFloat(formattedEtherBalance);
      !cancelled && setAmountBalanceEther(balanceEther);
    });
    return () => {
      cancelled = true;
    };
  }, [userWallets, client, action]);

  const submitWithdraw = async () => {
    // The balance was read when the form opened; it may have changed since.
    try {
      const balance = await getWalletBalance(solWallet?.address || "", eclipseRpc);
      const lamports = Math.round(balance * 10 ** 9);
      setEclipseLamports(lamports);
      if (parseFloat(amountEther as string) > maxWithdrawalEth(lamports, isMainnet)) {
        return;
      }
    } catch (error) {
      console.error("Failed to refresh the Eclipse balance", error);
    }
    if (isInstantOnly) {
      // The percentage buttons can give more decimals than ETH on Eclipse has.
      const [whole, decimals = ""] = String(amountEther).split(".");
      onInstantWithdraw(`${whole}.${decimals.slice(0, 9)}`);
      return;
    }
    setIsWithdrawFlowOpen(true);
  };

  const submitDeposit = async () => {
    if (isDepositDisabled) return;
    setIsModalOpen(true);
    setEthTxStatus("Continue in your wallet");
    const destinationBytes32 = solanaToBytes32(solWallet?.address || "");
    const [account] = await walletClient!.getAddresses();
    const weiValue = parseEther(amountEther?.toString() || "");

    try {
      const { request } = await client.simulateContract({
        //@ts-ignore
        address: contractAddress,
        abi: CONTRACT_ABI,
        functionName: "deposit",
        args: [destinationBytes32, weiValue],
        account,
        value: weiValue,
        chain: isMainnet ? mainnet : sepolia,
      });
      let txResponse = await walletClient!.writeContract(request);
      // rabby returns the tx hash without 0x
      if (!txResponse.startsWith("0x")) txResponse = `0x${txResponse}`;

      setEthTxStatus("Confirming");
      await client.waitForTransactionReceipt({
        hash: txResponse,
        retryCount: 150,
        retryDelay: 2_000,
        confirmations: 1,
      });
      const txData = await generateTxObjectForDetails(
        provider ? provider.provider : client,
        txResponse,
      );

      setAmountEther("");
      addNewDeposit(txData);
      setCurrentTx(txData);
    } catch (error) {
      setIsModalOpen(false);
      console.error("Failed to deposit", error);
    }
  };

  function determineButtonClass(): string {
    if (isThirdpartyBridgeModalOpen) {
      ("submit-button disabled");
    }

    if (!evmWallet || !solWallet) {
      return "submit-button disabled";
    }
    if (isDepositDisabled) {
      return "submit-button disabled";
    }
    if (!amountEther) {
      return "submit-button disabled";
    }
    if (parseFloat(amountEther as string) < MIN_ACTION_AMOUNT) {
      return "submit-button disabled";
    }
    if (isBelowWithdrawFee) {
      return "submit-button disabled";
    }

    if (isOverBalance) {
      return "submit-button alarm";
    }
    return "submit-button";
  }

  function determineButtonText(): string {
    if (!evmWallet && solWallet) {
      return "Connect Ethereum Wallet";
    }
    if (evmWallet && !solWallet) {
      return "Connect Eclipse Wallet";
    }
    if (!evmWallet && !solWallet) {
      return "Connect Wallets";
    }
    if (isDepositDisabled) {
      return canDeposit === null ? "Checking..." : "Deposits are disabled";
    }
    if (!amountEther) {
      return action;
    }
    if (parseFloat(amountEther as string) < MIN_ACTION_AMOUNT) {
      return `Min amount ${MIN_ACTION_AMOUNT} ETH`;
    }
    if (isBelowWithdrawFee) {
      return "Amount too low to cover the relayer fee";
    }

    if (isOverBalance) {
      // Enough for the amount itself, but not for the fees on top of it.
      if (
        action === Action.Withdraw &&
        eclipseLamports !== null &&
        parseFloat(amountEther as string) <= eclipseLamports / 10 ** 9
      ) {
        return `Max amount ${maxWithdrawal} ETH`;
      }
      return "Insufficient Funds";
    }
    if (isInstantOnly) {
      return "Continue with Instant";
    }

    return action;
  }

  const networkBoxes = [
    <NetworkBox
      key="eth"
      imageSrc="eth.png"
      direction={action === Action.Deposit ? "From" : "To"}
      chainName={isMainnet ? "Ethereum Mainnet" : "Ethereum Sepolia"}
      onClickEvent={() => {
        if (evmWallet) {
          handleUnlinkWallet(evmWallet.id);
          setIsEvmDisconnected(!isEvmDisconnected);
        }
      }}
      walletChain="EVM"
      showConnect={!evmWallet && isEvmDisconnected && !isSolDisconnected}
      wallet={evmWallet}
      balanceEther={balanceEther}
      amountEther={amountEther}
      setAmountEther={setAmountEther}
      gasPriceWei={gasPriceWei}
      maxPriorityFeePerGasWei={maxPriorityFeePerGasWei}
    />,
    <NetworkBox
      key="eclipse"
      imageSrc={isMainnet ? "eclipse.png" : "eclipse-testnet.png"}
      direction={action === Action.Deposit ? "To" : "From"}
      chainName={isMainnet ? "Eclipse Mainnet" : "Eclipse Testnet"}
      onClickEvent={() => {
        if (solWallet) {
          handleUnlinkWallet(solWallet.id);
          setIsSolDisconnected(!isSolDisconnected);
        }
      }}
      walletChain="SOL"
      maxAmountEther={maxWithdrawal}
      showConnect={!solWallet && isSolDisconnected && !isEvmDisconnected}
      wallet={solWallet}
      balanceEther={balanceEther}
      amountEther={amountEther}
      setAmountEther={setAmountEther}
      gasPriceWei={gasPriceWei}
      maxPriorityFeePerGasWei={maxPriorityFeePerGasWei}
    />,
  ];

  if (action === Action.Withdraw) {
    networkBoxes.reverse();
  }

  return (
    <>
      <div
        className={isModalOpen ? "status-overlay active" : "status-overlay"}
      ></div>
      {!isModalOpen && (
        <div>
          <div className="network-section">
            <div
              className="arrow-container cursor-pointer"
              onClick={switchAction}
            >
              <TransferArrow />
            </div>

            {networkBoxes[0]}
            {networkBoxes[1]}
          </div>
          {action === Action.Deposit && (
            <ExtendedDetails
              amountEther={amountEther}
              minAmount={MIN_ACTION_AMOUNT}
              target="Eclipse"
              feeInEth={gasPrice && DEPOSIT_TX_GAS_LIMIT * (gasPrice / 10 ** 9)}
            />
          )}

          {isInstantOnly && (
            <div className="tx-sum !h-[auto] px-[14px] py-[12px] text-center text-[14px] text-[#ffffff99]">
              The standard bridge needs at least {MAINNET_PROGRAM_MIN_WITHDRAWAL}{" "}
              ETH. Use Instant for smaller amounts: it takes seconds, with no
              claim step. You&apos;ll see the fee before you confirm.
            </div>
          )}

          {action === Action.Withdraw && !isInstantOnly && (
            <ExtendedDetails
              amountEther={amountEther}
              minAmount={MIN_ACTION_AMOUNT}
              target="Ethereum"
              feeInEth={WITHDRAW_TX_FEE}
            />
          )}
          {!evmWallet || !solWallet ? (
            <DynamicConnectButton
              buttonClassName={`wallet-connect-button w-full`}
              buttonContainerClassName={`submit-button connect-btn ${isThirdpartyBridgeModalOpen ? "disabled" : ""}`}
            >
              <span style={{ width: "100%" }}> {determineButtonText()}</span>
            </DynamicConnectButton>
          ) : (
            <button
              className={`w-full deposit-button p-4 ${determineButtonClass()}`}
              disabled={isDepositDisabled}
              onClick={
                action === Action.Deposit ? submitDeposit : submitWithdraw
              }
            >
              {determineButtonText()}
            </button>
          )}
        </div>
      )}

      {isModalOpen && (
        <TransactionDetails
          ethStatus={ethTxStatus}
          from={"deposit"}
          tx={currentTx}
          closeModal={() => {
            setTimeout(() => {
              setIsModalOpen(false), setCurrentTx(null);
            }, 100);
          }}
        />
      )}

      {isWithdrawFlowOpen && action === Action.Withdraw && (
        <WithdrawDetails
          ethStatus="completed"
          from="withdraw"
          tx={currentTx}
          closeModal={() => {
            setTimeout(() => {
              setIsWithdrawFlowOpen(false), setCurrentTx(null);
            }, 100);
          }}
          ethAmount={
            Number(parseEther(amountEther?.toString() || "")) / 10 ** 18
          }
        />
      )}
    </>
  );
};
