import React from "react";
import { tokenOptions } from "../constants/tokens";
import { formatUnits } from "viem";
import Image from "next/image";
import "./styles.css";
import { Tooltip } from "./Tooltip";

interface RedeemSummaryCardProps {
  depositAsset: string;
  exchangeRate: string;
  totalFees: string;
  bridgeFee: string;
  slippage: string;
}

export function RedeemSummaryCard({
  depositAsset,
  exchangeRate,
  totalFees,
  bridgeFee,
  slippage,
}: RedeemSummaryCardProps) {
  const depositAssetSymbol = tokenOptions.find(
    (token) => token.value === depositAsset,
  )?.label;
  const tEthValue = exchangeRate
    ? 1 / Number(formatUnits(BigInt(exchangeRate), 6))
    : 0;
  const formattedExchangeRate = `1 ${depositAssetSymbol} = ${tEthValue.toFixed(3)} tUSD`;

  return (
    <div className="mint-card">
      <div className="redeem-summary-grid">
        <div className="redeem-summary-item">
          <p className="standard-text">{formattedExchangeRate}</p>
        </div>
        <div className="redeem-summary-item">
          <p className="standard-text">Total Cost</p>
          <p className="green-mint-text-sm">{totalFees}</p>
        </div>
        <div className="redeem-summary-item flex items-center">
          <p className="standard-text">Max Slippage</p>
          <Tooltip text="If the vault's rate drops by more than this before your withdrawal goes through, it fails instead of paying out less." />
        </div>
        <div className="redeem-summary-item">
          <p className="green-mint-text-sm">
            {(parseFloat(slippage) * 100).toFixed(2)}%
          </p>
        </div>
        <div className="redeem-summary-item">
          <p className="standard-text">Bridge Fee</p>
          <Tooltip text="Fee charged by Hyperlane, the underlying bridge provider." />
        </div>
        <div className="redeem-summary-item">
          <p className="green-mint-text-sm">{bridgeFee}</p>
        </div>
        <div className="redeem-summary-item">
          <p className="standard-text">Arrives</p>
          <Tooltip text="Withdrawn directly from the vault on Ethereum in one transaction, with no solver to wait for." />
        </div>
        <div className="redeem-summary-item">
          <p className="green-mint-text-sm">Right away</p>
        </div>
      </div>
      <div className="border-t border-[#252525] flex justify-center gap-1 items-center p-3">
        <p className="text-white/30 text-sm font-medium">Powered by</p>
        <Image src="/nucleus.svg" alt="nucleus" width={16} height={16} />
        <p className="text-white/30 text-sm font-medium">Nucleus</p>
      </div>
    </div>
  );
}
