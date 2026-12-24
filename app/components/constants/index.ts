import { parseAbi } from "viem";
import abi from "./abi.json";

export const MIN_DEPOSIT_AMOUNT    = 0.002;
export const MIN_WITHDRAWAL_AMOUNT = 0.002;
// The deployed mainnet program rejects withdrawals below this (AmountTooSmall),
// although its error text and source say 0.002. Testnet does accept 0.002.
// Mainnet withdrawals under it are sent to the Instant tab instead.
export const MAINNET_PROGRAM_MIN_WITHDRAWAL = 0.01;
// Smallest mainnet withdrawal we send to Instant. Its fee is mostly fixed, so it
// takes a larger share of smaller amounts: 4-6% of 0.0005 ETH in December 2026
// quotes, and it moves with gas prices.
export const MIN_INSTANT_WITHDRAWAL = 0.0005;

export const CONTRACT_ABI = abi;

export const TREASURY_ABI = parseAbi([
  "function hasRole(bytes32 role, address account) view returns (bool)",
]);

// treasury DEPOSITOR_ROLE() constant, same on mainnet and sepolia; hardcoded to save an RPC round trip
export const TREASURY_DEPOSITOR_ROLE = "0xd50fd8c1b5fa5213a5974932fcc33d2992a99225bc9319caf7cf652d0d2b9acf";

export const DEPOSIT_TX_GAS_LIMIT: number = 113200; // max actually looks like 88100; overestimate for now
export const WITHDRAW_TX_FEE: number = 0.00000005 // ether, coming from Eclipse

// Transaction and account links. eclipsescan.xyz was discontinued; Eclipse's
// own explorer takes the same /tx/<signature>?cluster=... links.
export const ECLIPSE_EXPLORER_URL = 'https://explorer.eclipse.xyz'
// The sidebar's Eclipsescan entry still points here.
export const ECLIPSESCAN_URL = 'https://eclipsescan.xyz'

export const ETHERSCAN_MAINNET_URL = 'https://etherscan.io'
export const ETHERSCAN_TESTNET_URL = 'https://sepolia.etherscan.io'