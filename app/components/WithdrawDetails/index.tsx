import "./transaction-details.css";
import { useContext, useEffect, useState } from "react";
import { Cross, Arrow, TransactionIcon } from "../icons";
import { timeAgo, timeLeft } from "@/lib/activityUtils";
import { useSidebar } from "@/app/contexts/SidebarContext";
import { EthereumDataContext } from "@/app/context";
import { Transport, Chain, Account } from "viem";
import { useTransaction } from "../TransactionPool";
import { createPublicClient, http, WalletClient } from "viem";
import { mainnet, sepolia } from "viem/chains";
import { getGasPrice } from "viem/actions";
import { CONTRACT_ABI, WITHDRAW_TX_FEE } from "../constants";
import {
  composeEclipsescanUrl,
  composeEtherscanCompatibleTxPath,
  useNetwork,
} from "@/app/contexts/NetworkContext";
import {
  withdrawEthereum,
  byteArrayToHex,
  convertLosslessToNumbers,
  WithdrawObject,
} from "@/lib/withdrawUtils";
import { useWallets } from "@/app/hooks/useWallets";
import { Options } from "@/lib/networkUtils";
import { Loading } from "@/app/components/icons";
import { SolanaWalletConnector } from "@dynamic-labs/solana";
import { estimateRelayerFeeEth, formatEth, weiToEth } from "@/lib/withdrawFees";
import { describeWalletError } from "@/lib/walletErrors";

interface TransactionDetailsProps {
  from: "deposit" | "withdraw" | "";
  closeModal: () => void;
  tx: any;
  ethStatus?: string;
  ethAmount: Number;
}

enum InitiateTxStates {
  NotReady = "",
  InWallet = "Approve in wallet",
  Confirming = "Confirming",
  Done = "Done",
}

function describeInitiateError(error: unknown): string {
  console.error("Withdraw failed", error);
  return describeWalletError(error, "The withdrawal could not be started");
}

enum WaitingPeriodState {
  Waiting = "Waiting",
  Ready = "Done",
  Closed = "Closed",
}

// we will have 3 states
//
// 1 initiate transaction state
// 2 waiting period state
// 3 claim
//
//

const TransactionDirection: React.FC<{ from: string }> = ({ from }) => {
  const { selectedOption } = useNetwork();
  const isMainnet = selectedOption === Options.Mainnet;

  const chains = [
    { src: "eth.png", name: "Ethereum" },
    { src: isMainnet ? "eclipse.png" : "eclipse-testnet.png", name: "Eclipse" },
  ];
  from === "withdraw" && chains.reverse();
  const [fromChain, toChain] = chains;

  return (
    <div className="logo-header flex flex-row items-center">
      <img src={fromChain.src} alt={fromChain.name} className="chain-logo" />
      <Arrow />
      <img src={toChain.src} alt={toChain.name} className="chain-logo" />
    </div>
  );
};

const TxInfo: React.FC<{
  name: string;
  grayText: string;
  greenText: string;
}> = ({ name, grayText, greenText }) => {
  return (
    <div className="flex flex-row justify-between items-center gap-3">
      <span className="info-name whitespace-nowrap">{name}</span>
      <div className="flex flex-row flex-wrap justify-end gap-x-2 text-right">
        <span className="gray-text whitespace-nowrap"> {grayText} </span>
        <span className="green-text whitespace-nowrap"> {greenText} </span>
      </div>
    </div>
  );
};

const CheckGreen: React.FC = () => {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 25 25"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.5 2.5C6.97715 2.5 2.5 6.97715 2.5 12.5C2.5 18.0228 6.97715 22.5 12.5 22.5C18.0228 22.5 22.5 18.0228 22.5 12.5C22.5 6.97715 18.0228 2.5 12.5 2.5ZM16.274 10.6333C16.6237 10.2058 16.5607 9.5758 16.1332 9.22607C15.7058 8.87635 15.0758 8.93935 14.726 9.36679L10.9258 14.0116L9.70711 12.7929C9.31658 12.4024 8.68342 12.4024 8.29289 12.7929C7.90237 13.1834 7.90237 13.8166 8.29289 14.2071L10.2929 16.2071C10.4927 16.4069 10.7676 16.5129 11.0498 16.4988C11.332 16.4847 11.595 16.3519 11.774 16.1333L16.274 10.6333Z"
        fill="#A1FEA0"
      />
    </svg>
  );
};

export const WithdrawDetails: React.FC<TransactionDetailsProps> = ({
  from,
  closeModal,
  tx,
  ethStatus,
  ethAmount,
}) => {
  const [gasPrice, ethPrice, blockNumber] = useContext(EthereumDataContext) ?? [
    null,
    null,
    null,
  ];
  const {
    transactions,
    deposits,
    withdrawals,
    setWithdrawals,
    withdrawTransactions,
    trackNewWithdrawal,
  } = useTransaction();
  const {
    waitingPeriod,
    relayerAddress,
    configAccount,
    eclipseRpc,
    bridgeProgram,
    selectedOption,
    contractAddress,
    legacyAddress,
  } = useNetwork();
  const { userWallets, evmWallet, solWallet } = useWallets();
  const [txHash, setTxHash] = useState<string | null>(null);
  const [checkbox, setCheckbox] = useState<boolean>(false);
  const [withdrawAmount, setWithdrawAmount] = useState<number>(
    ethAmount as number
  );
  const [isClaimFlowOpen, setIsClaimFlowOpen] = useState<boolean>(false);
  const [buttonText, setButtonText] = useState<string>("Claim Now");
  const { isSidebar } = useSidebar();

  const [initiateStatus, setInitiateStatus] = useState<InitiateTxStates>(
    InitiateTxStates.NotReady
  );
  const [initiateError, setInitiateError] = useState<string | null>(null);
  const [waitingPeriodStatus, setWaitingPeriodStatus] =
    useState<WaitingPeriodState>(WaitingPeriodState.Waiting);
  const ONE_GWEI = BigInt(1_000_000_000);

  // Before the relayer authorizes the withdrawal there is no tx and no fee yet, so
  // estimate it; after, use the fee_wei the contract deducts on claim.
  const amountEth = Number(ethAmount ? ethAmount : withdrawAmount);
  const isFeeEstimate = !tx;
  const relayerFeeEth: number | null = tx
    ? weiToEth(tx[0].message.fee_wei)
    : gasPrice
      ? estimateRelayerFeeEth(gasPrice)
      : null;
  const receiveEth =
    relayerFeeEth === null ? null : Math.max(amountEth - relayerFeeEth, 0);
  const usd = (eth: number) => (ethPrice ? `$${(eth * ethPrice).toFixed(2)}` : "");

  useEffect(() => {
    if (!tx) return;
    const withdrawal = withdrawTransactions.get(tx[0].message.withdraw_id);
    setTxHash(
      withdrawal?.transaction ? withdrawal?.transaction.signature : "0xhash"
    );

    const hexAmount = tx[0].message.amount_wei;
    setWithdrawAmount(Number(parseInt(hexAmount, 16)) / 10 ** 18);
    // withdrawTransactions: show the link once the lookup finishes, even if
    // the modal was opened before it did.
  }, [tx, withdrawTransactions]);

  useEffect(() => {
    if (!tx) return;
    if (tx[1] === "Processing")
      setWaitingPeriodStatus(WaitingPeriodState.Waiting);
    if (tx[1] === "Pending") setWaitingPeriodStatus(WaitingPeriodState.Ready);
    if (tx[1] === "Closed") setWaitingPeriodStatus(WaitingPeriodState.Closed);
  }, []);

  const submitClaim = async () => {
    setIsClaimFlowOpen(true);
    setButtonText("Approve Transaction");
    const isMainnet = selectedOption === Options.Mainnet;
    let walletClient =
      //@ts-ignore
      evmWallet?.connector.getWalletClient<
        WalletClient<Transport, Chain, Account>
      >();
    const client = createPublicClient({
      chain: isMainnet ? mainnet : sepolia,
      transport: isMainnet
        ? http(
            "https://empty-responsive-patron.quiknode.pro/91dfa8475605dcdec9afdc8273578c9f349774a1/"
          )
        : http("https://ethereum-sepolia-rpc.publicnode.com"),
      cacheTime: 0,
    });
    const [account] = await walletClient!.getAddresses();
    const message = {
      from: "0x" + byteArrayToHex(convertLosslessToNumbers(tx[0].message.from)),
      destination: tx[0].message.destination,
      amountWei: tx[0].message.amount_wei,
      withdrawId: tx[0].message.withdraw_id,
      feeReceiver: tx[0].message.fee_receiver,
      feeWei: tx[0].message.fee_wei,
    };
    // Route every claim to the configured contract address, which should be V3 contract now.
    const targetContractAddress = contractAddress;

    try {
      // claimWithdraw is about 75k gas
      let txResponse = await walletClient!.writeContract({
        //@ts-ignore
        address: targetContractAddress,
        abi: CONTRACT_ABI,
        functionName: "claimWithdraw",
        args: [message],
        account,
        gas: BigInt(250_000), // Set a 100k gas limit for the claim transaction
        value: BigInt(0),
        chain: isMainnet ? mainnet : sepolia,
      });
      if (!txResponse.startsWith("0x")) txResponse = `0x${txResponse}`;

      setButtonText("Confirming");
      await client.waitForTransactionReceipt({
        hash: txResponse,
        retryCount: 150,
        retryDelay: 2_000,
        confirmations: 1,
      });
      setWaitingPeriodStatus(WaitingPeriodState.Closed);

      // Functional update: the list may have been refreshed by polling
      // while we waited for the receipt.
      setWithdrawals((prev) =>
        (prev ?? []).map((item) =>
          item[0].message.withdraw_id === tx[0].message.withdraw_id
            ? ([item[0], "Closed"] as WithdrawObject)
            : item
        )
      );
    } catch (error) {
      console.log(`❌ Failed to claim from contract ${targetContractAddress}:`, error);
    }
    setIsClaimFlowOpen(false);
    setButtonText("Claim Now");
  };

  const transaction = tx && transactions.get(tx.hash);

  const eclipseTx = transaction?.eclipseTxHash ?? null;

  const handleInitiate = async () => {
    if (!checkbox || initiateStatus === InitiateTxStates.InWallet) {
      return;
    }

    setInitiateStatus(InitiateTxStates.InWallet);
    setInitiateError(null);
    try {
      let _txHash = await withdrawEthereum(
        (solWallet?.connector as SolanaWalletConnector).getSigner(),
        evmWallet?.address || "",
        eclipseRpc,
        configAccount,
        relayerAddress,
        bridgeProgram,
        ethAmount as number,
        solWallet?.key
      );
      setInitiateStatus(InitiateTxStates.Confirming);
      setInitiateStatus(InitiateTxStates.Done);
      setTxHash(_txHash ?? null);
      trackNewWithdrawal();
    } catch (error) {
      // Without this the step stays on "Approve in wallet" after the user
      // rejects the transaction in the wallet.
      setInitiateStatus(InitiateTxStates.NotReady);
      setInitiateError(describeInitiateError(error));
    }
  };

  function getButtonText() {
    if (txHash) {
      return "Close";
    }

    if (initiateStatus === InitiateTxStates.Confirming) {
      return "Confirming";
    }

    if (initiateStatus === InitiateTxStates.InWallet) {
      return "Approve in Wallet";
    }

    return "Initiate Withdrawal";
  }

  return (
    <div
      className={`transaction-details-modal flex flex-col items-center ml-[0px] ${isSidebar ? "sm:ml-[110px]" : "sm:ml-[34px]"}`}
    >
      <div className="transaction-details-header flex flex-row items-center justify-between">
        <div></div>
        <span>Withdraw</span>
        <div onClick={closeModal}>
          <Cross crossClassName="modal-cross" />
        </div>
      </div>

      <TransactionDirection from={from} />

      <div className="status-panel">
        <div className="panel-elem flex flex-row items-center justify-between">
          <div className="left-side flex flex-row items-center">
            <div
              className={
                initiateStatus !== InitiateTxStates.NotReady || txHash
                  ? "white-text"
                  : "gray-text"
              }
              style={{ fontSize: "16px" }}
            >
              1. Initiate Withdraw
            </div>
            {txHash && txHash !== "0xhash" && (
              <div className="gray-text">
                <a
                  href={composeEclipsescanUrl(
                    selectedOption,
                    composeEtherscanCompatibleTxPath(txHash)
                  )}
                  target="_blank"
                >
                  View Txn
                </a>
              </div>
            )}
          </div>
          {(initiateStatus !== InitiateTxStates.NotReady || txHash) && (
            <div
              className={`flex flex-row items-center gap-1 ${txHash ? "completed" : "loading"}-item status-item`}
            >
              <TransactionIcon
                iconType={txHash ? "completed" : "loading"}
                className="tx-done-icon"
                isGreen={true}
              />
              <span>{txHash ? "Done" : initiateStatus}</span>
            </div>
          )}
        </div>

        <div className="panel-elem flex flex-row items-center justify-between">
          <div className="left-side flex flex-row">
            <div
              className={
                initiateStatus === InitiateTxStates.Done || txHash
                  ? "white-text"
                  : "gray-text"
              }
            >
              2. Wait {waitingPeriod}
            </div>
          </div>
          {(initiateStatus === InitiateTxStates.Done || txHash) && (
            <div
              className={`flex flex-row items-center gap-1 ${waitingPeriodStatus === WaitingPeriodState.Waiting ? "loading" : "completed"}-item status-item`}
            >
              <TransactionIcon
                iconType={
                  waitingPeriodStatus === WaitingPeriodState.Waiting
                    ? "loading"
                    : "completed"
                }
                className="tx-done-icon"
                isGreen={true}
              />
              <span>
                {waitingPeriodStatus === WaitingPeriodState.Ready ||
                waitingPeriodStatus === WaitingPeriodState.Closed ? (
                  "Done"
                ) : (
                  <div className="flex flex-row gap-2 items-center justify-center">
                    <p>Waiting</p>{" "}
                    <p className="green-text">
                      ~{" "}
                      {tx
                        ? timeLeft(parseInt(tx[0].start_time, 16) * 1000)
                        : waitingPeriod}
                    </p>
                  </div>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="panel-elem flex flex-row items-center justify-between">
          <div className="left-side flex flex-row items-center">
            <div className={tx ? "white-text" : "gray-text"}>
              3. Ready for Claim
            </div>
            <div className="gray-text">
              {false && (
                <a
                  href={composeEclipsescanUrl(
                    selectedOption,
                    composeEtherscanCompatibleTxPath(eclipseTx)
                  )}
                  target="_blank"
                >
                  View Txn
                </a>
              )}
            </div>
          </div>
          {(waitingPeriodStatus === WaitingPeriodState.Ready ||
            waitingPeriodStatus === WaitingPeriodState.Closed) && (
            <div
              className={`flex flex-row items-center gap-1 completed-item status-item`}
            >
              <TransactionIcon
                iconType={"completed"}
                className="tx-done-icon"
              />
              <span>Done</span>
            </div>
          )}
        </div>
      </div>
      {
        <div
          className="flex w-full flex-col"
          style={{ marginTop: "30px", gap: "12px", padding: "0 10px" }}
        >
          <TxInfo
            name="Withdraw Amount"
            grayText={usd(amountEth)}
            greenText={`${formatEth(amountEth)} ETH`}
          />

          <TxInfo
            name={isFeeEstimate ? "Relayer Fee (est.)" : "Relayer Fee"}
            grayText={relayerFeeEth === null ? "" : usd(relayerFeeEth)}
            greenText={relayerFeeEth === null ? "-" : `${formatEth(relayerFeeEth)} ETH`}
          />

          <TxInfo
            name={isFeeEstimate ? "You Receive (est.)" : "You Receive"}
            grayText={receiveEth === null ? "" : usd(receiveEth)}
            greenText={receiveEth === null ? "-" : `${formatEth(receiveEth)} ETH`}
          />

          <TxInfo
            name="Waiting Period"
            grayText={``}
            greenText={`~ ${waitingPeriod}`}
          />

          <TxInfo
            name="Transaction Fee"
            grayText={`$${ethPrice && (Number(WITHDRAW_TX_FEE) * ethPrice).toFixed(5)}`}
            greenText={`${Number(WITHDRAW_TX_FEE).toFixed(8)} ETH`}
          />

          <div className="flex flex-row justify-between items-center">
            <span className="info-name">Asset</span>
            <div className="flex flex-row gap-2 items-center">
              <img
                src="eth.png"
                alt="Ethereum"
                style={{
                  objectFit: "cover",
                  height: "16px",
                  width: "16px",
                }}
              />
              <span className="green-text">Ethereum</span>
            </div>
          </div>

          {(from ? eclipseTx : true) && (
            <TxInfo
              name="Age"
              grayText={""}
              greenText={timeAgo(tx.timeStamp)}
            />
          )}
        </div>
      }

      {txHash &&
        waitingPeriodStatus !== WaitingPeriodState.Ready &&
        waitingPeriodStatus !== WaitingPeriodState.Closed && (
        <div className="flex w-full items-center justify-center modal-info-withdraw mb-[20px]">
          {" "}
          You may close this window anytime
        </div>
      )}

      {!txHash && (
        <div
          className="
            flex w-full items-center justify-center
            py-[4px] px-[8px] h-[42px]
            rounded-[10px]
            bg-[#a1fea00d] gap-[12px] text-[16px] font-medium
            text-[#a1fea099] mt-[30px]
            border-[1px] border-[#a1fea01a]
            h-[66px] text-left
            cursor-pointer mb-[10px]
      "
          onClick={() => setCheckbox(!checkbox)}
        >
          {checkbox ? (
            <CheckGreen />
          ) : (
            <span className="w-[18px] h-[18px] border-[2px] rounded-[50%] border-[#a1fea099] ml-[7px]"></span>
          )}
          <span className="w-[396px]">
            I understand that it will take {waitingPeriod} until my funds are
            ready to claim on Ethereum Mainnet.
          </span>
        </div>
      )}

      {/* Claimed: nothing left to do, so end like a completed deposit. */}
      {waitingPeriodStatus === WaitingPeriodState.Closed && (
        <button onClick={closeModal} className="done-button">
          Done
        </button>
      )}
      {waitingPeriodStatus !== WaitingPeriodState.Ready &&
        waitingPeriodStatus !== WaitingPeriodState.Closed && (
        <button
          onClick={txHash ? closeModal : handleInitiate}
          className={`initiate-button flex items-center justify-center gap-[8px]
            ${(txHash || initiateStatus === InitiateTxStates.InWallet) && "!text-[#ffffff4d] !bg-[#ffffff0d] cursor-pointer"}
            ${!checkbox && "!text-[#ffffff4d] cursor-not-allowed !bg-[#ffffff0d]"}`}
        >
          {initiateStatus === InitiateTxStates.InWallet && (
            <Loading loadingClassName="" style={{}} />
          )}
          {getButtonText()}
        </button>
      )}
      {initiateError && !txHash && (
        <div className="mt-[10px] w-full text-center text-[14px] text-[#EB4D4D]">
          {initiateError}
        </div>
      )}
      {waitingPeriodStatus === WaitingPeriodState.Ready && (
        <button
          className={`initiate-button flex items-center justify-center gap-[8px] !mt-[25px]
            ${buttonText != "Claim Now" && "!text-[#ffffff4d] cursor-not-allowed !bg-[#ffffff0d]"}`}
          onClick={isClaimFlowOpen ? () => {} : submitClaim}
        >
          {buttonText != "Claim Now" && (
            <Loading loadingClassName="" style={{}} />
          )}
          {buttonText}
        </button>
      )}
    </div>
  );
};
