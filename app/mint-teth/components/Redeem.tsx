import { useWalletClient, useWallets } from "@/app/hooks";
import { mainnetPublicClient } from "@/lib/mainnetPublicClient";
import { describeWalletError } from "@/lib/walletErrors";
import {
  DynamicConnectButton,
  useDynamicContext,
} from "@dynamic-labs/sdk-react-core";
import classNames from "classnames";
import { useEffect, useMemo, useState } from "react";
import {
  Account,
  Address,
  Chain,
  formatUnits,
  parseUnits,
  Transport,
  WalletClient,
} from "viem";
import {
  chainOptions,
  redeemTokenOptions,
  tethEvmTokenAddress,
  tethSvmTokenAddress,
} from "../constants/tokens";
import { useBulkWithdraw } from "../hooks/useBulkWithdraw";
import { useTokenTransfer } from "../hooks/useTokenTransfer";
import { balanceOf } from "../lib/balanceOf";
import { getRate } from "../lib/getRate";
import { getRateInQuote } from "../lib/getRateInQuote";
import { latestRoundData } from "../lib/latestRoundData";
import { waitForBalance } from "../lib/waitForBalance";
import { getSolanaBalance } from "../utils/getSolanaBalance";
import { sanitizeInput } from "../utils/sanitizeInput";
import { MintTransactionDetails } from "./MintTransactionDetails";
import { MintValueCard } from "./MintValueCard";
import { RedeemSummaryCard } from "./RedeemSummaryCard";
import "./styles.css";
import { SelectOption } from "./EcSelect";
import { StepStatus } from "../types";

export function Redeem() {
  ///////////////////////
  // Constants
  ///////////////////////
  // Largest drop in the vault's rate accepted between the quote and the withdrawal.
  const slippage = 0.005;

  ///////////////////////
  // Hooks
  ///////////////////////
  const { handleUnlinkWallet } = useDynamicContext();
  const { evmWallet, solWallet } = useWallets();
  const {
    bulkWithdraw,
    transactionState: withdrawState,
    setTransactionState: setWithdrawState,
  } = useBulkWithdraw();
  const {
    triggerTransactions,
    transactionState: tokenTransferState,
    setTransactionState,
    interchainTransferFee,
  } = useTokenTransfer();

  ///////////////////////
  // State
  ///////////////////////
  const [walletClient, setWalletClient] = useState<WalletClient<
    Transport,
    Chain,
    Account
  > | null>(null);
  const [redeemAmount, setRedeemAmount] = useState<string>("");
  const [receiveAsset, setReceiveAsset] = useState<string>(
    redeemTokenOptions[0].value,
  );
  // Waiting for bridged tETH to land on Ethereum
  const [arrivalState, setArrivalState] = useState<StepStatus>(
    StepStatus.NOT_STARTED,
  );
  const [assetPerTethRate, setAssetPerTethRate] = useState<string>("");
  const [ethPerAssetRate, setEthPerAssetRate] = useState("");
  const [ethPerTethRate, setEthPerTethRate] = useState("");
  const [depositPending, setDepositPending] = useState<boolean>(false);
  const [tokenBalanceAsBigInt, setTokenBalanceAsBigInt] = useState<bigint>(
    BigInt(1),
  );
  const [isLoadingTokenBalance, setIsLoadingTokenBalance] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentTx, setCurrentTx] = useState<any>(null);
  const [depositTxHash, setDepositTxHash] = useState<string>("");
  // Why the last redeem stopped, shown in the redeem modal.
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [tethBalance, setTethBalance] = useState<string>("");
  const [tethBalanceLoading, setTethBalanceLoading] = useState(false);
  const [ethPrice, setEthPrice] = useState<string>("");
  const [sourceChain, setSourceChain] = useState<SelectOption | undefined>(
    chainOptions[0],
  );

  ///////////////////////
  // Derived values
  ///////////////////////
  const publicClient = mainnetPublicClient;

  // The vault's rate: units of the receive asset per tETH. bulkWithdraw pays
  // exactly this, with no solver discount.
  const rateAsBigInt = BigInt(assetPerTethRate || 0);

  const formattedTokenBalance = formatUnits(BigInt(tethBalance), 18);
  const redeemAmountAsBigInt = BigInt(parseUnits(redeemAmount, 18));

  // Bridge fee, paid only when redeeming from Eclipse
  const bridgeFeeInEth =
    sourceChain?.value === "eclipse" ? interchainTransferFee : BigInt(0);
  const bridgeFeeInUsdAsBigInt =
    (bridgeFeeInEth * BigInt(ethPrice)) / BigInt(1e8);
  const bridgeFeeInUsd = Number(formatUnits(bridgeFeeInUsdAsBigInt, 18));
  const formattedBridgeFeeInUsd =
    bridgeFeeInUsd > 0 && bridgeFeeInUsd < 0.01
      ? "<$0.01"
      : `$${new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(bridgeFeeInUsd)}`;

  // Total fees: the bridge fee is the only one
  const formattedTotalFeesInUsd = formattedBridgeFeeInUsd;

  const isOverBalance = BigInt(tethBalance) < redeemAmountAsBigInt;

  const isMintDisabled =
    depositPending ||
    !redeemAmount ||
    !receiveAsset ||
    !evmWallet ||
    isOverBalance ||
    Number(redeemAmount) === 0;

  const evmAddress = evmWallet?.address as `0x${string}` | undefined;
  const svmAddress = solWallet?.address as `0x${string}` | undefined;

  const ethPriceAsBigInt = ethPrice ? BigInt(ethPrice) : BigInt(0);

  // Redeem amount
  const redeemAmountInEth =
    (redeemAmountAsBigInt * BigInt(ethPerTethRate)) / BigInt(1e18);
  const redeemAmountInUsd =
    (redeemAmountInEth * ethPriceAsBigInt) / BigInt(1e8);
  const redeemAmountInUsdFormatted = Number(formatUnits(redeemAmountInUsd, 18));
  const formattedRedeemAmountInUsd =
    redeemAmountInUsdFormatted > 0 && redeemAmountInUsdFormatted < 0.01
      ? "<$0.01"
      : `$${new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(redeemAmountInUsdFormatted)}`;

  // Receive amount
  const receiveAmountAsBigInt =
    rateAsBigInt > BigInt(0)
      ? (redeemAmountAsBigInt * rateAsBigInt) / BigInt(1e18)
      : redeemAmountAsBigInt;
  const formattedReceiveAmount = formatUnits(receiveAmountAsBigInt, 18);

  const receiveAmountInEth = ethPerAssetRate
    ? (receiveAmountAsBigInt * BigInt(ethPerAssetRate)) / BigInt(1e18)
    : BigInt(0);

  const receiveAmountInUsd =
    (receiveAmountInEth * ethPriceAsBigInt) / BigInt(1e8);
  const receiveAmountInUsdFormatted = Number(
    formatUnits(receiveAmountInUsd, 18),
  );
  const formattedReceiveAmountInUsd =
    receiveAmountInUsdFormatted > 0 && receiveAmountInUsdFormatted < 0.01
      ? "<$0.01"
      : `$${new Intl.NumberFormat("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(receiveAmountInUsdFormatted)}`;

  // Memoized because it iterates over an array
  const { depositAssetLabel, depositAssetIcon } = useMemo(() => {
    const tokenOption = redeemTokenOptions.find(
      (token) => token.value === receiveAsset,
    );
    return {
      depositAssetLabel: tokenOption?.label,
      depositAssetIcon: tokenOption?.imageSrc,
    };
  }, [receiveAsset]);

  // Memoized because it returns a new array on every render
  const steps = useMemo(() => {
    return [
      {
        title: "1. Bridging tETH to Ethereum",
        status: tokenTransferState,
      },
      {
        title: "2. tETH arriving on Ethereum",
        status: arrivalState,
      },
      {
        title: `3. Withdrawing ${depositAssetLabel ?? ""}`,
        status: withdrawState,
        link: depositTxHash
          ? `https://etherscan.io/tx/${depositTxHash}`
          : undefined,
      },
    ];
  }, [
    arrivalState,
    depositAssetLabel,
    depositTxHash,
    tokenTransferState,
    withdrawState,
  ]);

  ///////////////////////
  // Use effects
  ///////////////////////

  useEffect(() => {
    let lWalletClient =
      //@ts-ignore
      evmWallet?.connector.getWalletClient<
        WalletClient<Transport, Chain, Account>
      >();
    lWalletClient && (lWalletClient.cacheTime = 0);
    setWalletClient(lWalletClient ?? null);
  }, [evmWallet?.connector]);

  // Set the balance of the SVM wallet
  useEffect(() => {
    async function getSvmBalance() {
      try {
        setTethBalanceLoading(true);
        if (sourceChain?.value === "eclipse" && svmAddress) {
          const balance = await getSolanaBalance(
            svmAddress,
            tethSvmTokenAddress,
          );
          setTethBalance(balance.toString());
        } else if (
          sourceChain?.value === "ethereum" &&
          evmAddress &&
          publicClient
        ) {
          const balance = await balanceOf({
            tokenAddress: tethEvmTokenAddress,
            userAddress: evmAddress,
            publicClient,
          });
          setTethBalance(balance.toString());
        }
      } catch (error) {
        console.error(error);
      } finally {
        setTethBalanceLoading(false);
      }
    }

    getSvmBalance();
  }, [evmAddress, publicClient, sourceChain?.value, svmAddress]);

  // Clear token balance when the wallet disconnects
  useEffect(() => {
    if (!evmWallet) {
      setTokenBalanceAsBigInt(BigInt(0));
    }
  }, [evmWallet]);

  // Get an updated exchange rate every time the deposit asset changes and every 30 seconds after that.
  useEffect(() => {
    let isCancelled = false;

    async function getExchangeRate(asset: Address) {
      if (!asset || !publicClient) return;
      const rate = await getRateInQuote({ quote: asset }, { publicClient });
      let _ethPerAssetRate: BigInt;
      if (asset === "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2") {
        _ethPerAssetRate = BigInt(1e18);
      } else {
        _ethPerAssetRate = await getRate(
          { tokenAddress: asset },
          { publicClient },
        );
      }
      const _ethPerTethRate = await getRateInQuote(
        { quote: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" }, // WETH
        { publicClient },
      );
      const _ethPrice = await latestRoundData({ publicClient });

      // Only update if the asset hasn't changed
      if (!isCancelled && asset === receiveAsset) {
        setAssetPerTethRate(rate.toString());
        setEthPerAssetRate(_ethPerAssetRate.toString());
        setEthPerTethRate(_ethPerTethRate.toString());
        setEthPrice(_ethPrice.toString());
      }
    }

    getExchangeRate(receiveAsset as `0x${string}`);

    // Get an updated exchange rate every 30 seconds
    const intervalId = setInterval(() => {
      getExchangeRate(receiveAsset as `0x${string}`);
    }, 30_000);

    return () => {
      isCancelled = true;
      clearInterval(intervalId);
    };
  }, [receiveAsset, publicClient]);

  // Get the token balance
  useEffect(() => {
    async function getTokenBalance() {
      try {
        if (!publicClient || !evmWallet || tokenBalanceAsBigInt != BigInt(1))
          return;
        setIsLoadingTokenBalance(true);
        const _tokenBalanceAsBigInt = await balanceOf({
          tokenAddress: receiveAsset as `0x${string}`,
          userAddress: evmWallet.address as `0x${string}`,
          publicClient,
        });
        setTokenBalanceAsBigInt(_tokenBalanceAsBigInt);
      } catch (error) {
        console.error(error);
      } finally {
        setIsLoadingTokenBalance(false);
      }
    }

    getTokenBalance();
  }, [receiveAsset, evmWallet, publicClient]);

  ///////////////////
  // Actions
  ///////////////////

  function handleRedeemAmountChange(val: string) {
    const sanitizedInput = sanitizeInput(val, redeemAmount);
    setRedeemAmount(sanitizedInput);
  }

  function handleReceiveAssetChange(val: SelectOption) {
    setReceiveAsset(val.value);
  }

  function handleSourceChainChange(val: SelectOption) {
    setSourceChain(val);
  }

  function closeModal() {
    setTimeout(() => {
      setIsModalOpen(false);
      setRedeemError(null);
      setRedeemAmount("");
      setDepositTxHash("");
      setCurrentTx(null);
      setTransactionState(StepStatus.NOT_STARTED);
      setArrivalState(StepStatus.NOT_STARTED);
      setWithdrawState(StepStatus.NOT_STARTED);
    }, 100);
  }

  function handleClickMax() {
    setRedeemAmount(formattedTokenBalance);
  }

  function handleClickFiftyPercent() {
    setRedeemAmount((parseFloat(formattedTokenBalance) / 2).toString());
  }

  async function handleRedeem() {
    try {
      setRedeemError(null);
      setIsModalOpen(true);

      if (!evmAddress) throw new Error("No EVM address found");
      if (!walletClient) throw new Error("No Ethereum wallet client found");

      // Steps 1 and 2: bridge tETH from Eclipse and wait for it on Ethereum.
      // From Ethereum both are marked complete, so the modal keeps its shape.
      let shareAmount: bigint;
      if (sourceChain?.value === "eclipse") {
        // Hyperlane carries tETH with 9 decimals on Eclipse and 18 on Ethereum.
        const bridgedAmount = parseUnits(redeemAmount, 9);
        shareAmount = bridgedAmount * BigInt(1e9);
        const balanceBefore = await balanceOf({
          tokenAddress: tethEvmTokenAddress,
          userAddress: evmAddress,
          publicClient,
        });
        try {
          await triggerTransactions(bridgedAmount.toString());
        } catch (e) {
          setTransactionState(StepStatus.FAILED);
          throw e;
        }
        setArrivalState(StepStatus.LOADING);
        try {
          await waitForBalance({
            tokenAddress: tethEvmTokenAddress,
            userAddress: evmAddress,
            minimum: balanceBefore + shareAmount,
            publicClient,
          });
          setArrivalState(StepStatus.COMPLETED);
        } catch (e) {
          setArrivalState(StepStatus.FAILED);
          throw e;
        }
      } else {
        shareAmount = parseUnits(redeemAmount, 18);
        setTransactionState(StepStatus.COMPLETED);
        setArrivalState(StepStatus.COMPLETED);
      }

      // Step 3: withdraw from the vault at its current rate, refusing to pay
      // out less than the slippage allows.
      const asset = receiveAsset as `0x${string}`;
      const rate = await getRateInQuote({ quote: asset }, { publicClient });
      const expectedAssets = (shareAmount * rate) / BigInt(1e18);
      const minimumAssets =
        (expectedAssets * BigInt(Math.round((1 - slippage) * 10_000))) /
        BigInt(10_000);
      const txHash = await bulkWithdraw(
        { asset, shareAmount, minimumAssets, account: evmAddress },
        { publicClient, walletClient },
      );
      setDepositTxHash(txHash);
      setCurrentTx({ hash: txHash, status: "completed" });
    } catch (error) {
      console.error("Redeem failed", error);
      setRedeemError(describeWalletError(error, "The redeem stopped"));
      setDepositTxHash("");
      setCurrentTx(null);
    }
  }

  return (
    <>
      <div
        className={
          isModalOpen ? "mint-status-overlay active" : "mint-status-overlay"
        }
      ></div>
      {isModalOpen && (
        <MintTransactionDetails
          fromDeposit={true}
          closeModal={closeModal}
          tx={currentTx}
          steps={steps}
          depositAmountAsBigInt={redeemAmountAsBigInt}
          depositAssetLabel={depositAssetLabel}
          depositAssetIcon={depositAssetIcon}
          action="Redeem"
          error={redeemError}
        />
      )}
      <div className="flex flex-col gap-3">
        <MintValueCard
          title="Redeem from"
          chainName={sourceChain?.value === "ethereum" ? "Ethereum" : "Eclipse"}
          chainIconImg={
            sourceChain?.value === "ethereum" ? "/eth.png" : "/eclipse.png"
          }
          userAddress={
            sourceChain?.value === "ethereum" ? evmAddress : svmAddress
          }
          inputValue={redeemAmount}
          loadingTokenBalance={isLoadingTokenBalance}
          onChangeInput={handleRedeemAmountChange}
          depositAsset={{
            value: "0xtETH-solana",
            label: "tETH",
            imageSrc: "/token-teth.svg",
          }}
          isOverBalance={isOverBalance}
          tokenBalance={BigInt(tethBalance)}
          onClickMax={handleClickMax}
          onClickFiftyPercent={handleClickFiftyPercent}
          usdValue={formattedRedeemAmountInUsd}
          handleDisconnect={() => {
            if (sourceChain?.value === "ethereum") {
              evmWallet && handleUnlinkWallet(evmWallet.id);
            } else {
              solWallet && handleUnlinkWallet(solWallet.id);
            }
          }}
          tokenOptions={[]}
          selectedChain={sourceChain}
          onChangeChain={handleSourceChainChange}
          chainOptions={chainOptions}
          loadingTethBalance={tethBalanceLoading}
        />
        <MintValueCard
          title="Receive on"
          chainName="Ethereum"
          chainIconImg="/eth.png"
          userAddress={evmAddress}
          inputValue={formattedReceiveAmount}
          disabled={true}
          depositAsset={redeemTokenOptions.find(
            (token) => token.value === receiveAsset,
          )}
          tokenBalance={tokenBalanceAsBigInt}
          usdValue={formattedReceiveAmountInUsd}
          handleDisconnect={() => evmWallet && handleUnlinkWallet(evmWallet.id)}
          onChangeDepositAsset={handleReceiveAssetChange}
          tokenOptions={redeemTokenOptions}
          chainOptions={[]}
          selectedChain={chainOptions[1]}
          chainSelectDisabled
        />
        <RedeemSummaryCard
          depositAsset={receiveAsset}
          exchangeRate={rateAsBigInt.toString()}
          bridgeFee={formattedBridgeFeeInUsd}
          totalFees={formattedTotalFeesInUsd}
          slippage={slippage.toString()}
        />
        {evmAddress && svmAddress && (
          <button
            className={classNames("mint-button mt-3", {
              "mint-button-disabled": isMintDisabled,
            })}
            onClick={handleRedeem}
            disabled={isMintDisabled}
          >
            {depositPending ? "Redeeming..." : "Redeem"}
          </button>
        )}
        {(!evmAddress || !svmAddress) && (
          <DynamicConnectButton
            buttonClassName="wallet-connect-button w-full"
            buttonContainerClassName="submit-button connect-btn"
          >
            <span style={{ width: "100%" }}>
              {" "}
              {!evmAddress && !svmAddress
                ? "Connect Wallets"
                : "Connect Wallet"}
            </span>
          </DynamicConnectButton>
        )}
      </div>
    </>
  );
}
