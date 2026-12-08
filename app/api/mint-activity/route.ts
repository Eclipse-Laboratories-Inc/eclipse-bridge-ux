import { NextResponse } from "next/server";
import { decodeAbiParameters, keccak256, toHex } from "viem";
import type { MintActivityItem } from "@/lib/mintActivity";

// The user's tETH / tUSD mints and redeems on Ethereum, read from event logs
// on Etherscan. Nucleus' API only knows the old AtomicQueue redeem requests.
// Logs filtered by the user's address find every match however busy the
// wallet is; the user's transaction list stops at its latest 10,000 entries.
//
// - Redeem (Teller.bulkWithdraw): the vault emits
//   Exit(to indexed, asset indexed, amount, from indexed, shares), with
//   `from` the user whose shares were burned.
// - Mint (depositAndBridge): the vault's events only name the
//   deposit-and-bridge contract, but the user's own ERC-20 Transfer to that
//   contract names both, and its log address is the asset deposited.

const API_KEY = process.env.ETHERSCAN_API_KEY || "";
const ETHERSCAN_API = "https://api.etherscan.io/v2/api";

const vaults: Record<string, { boringVault: string; depositAndBridge: string }> = {
  teth: {
    boringVault: "0x19e099B7aEd41FA52718D780dDA74678113C0b32",
    depositAndBridge: "0xFbE0c54d696Fa6c93f35D4CA7D656561816C15F6",
  },
  tusd: {
    boringVault: "0x722a851B6798D65b80526562Fc3a36E19b1F883b",
    depositAndBridge: "0x762fCFcA1cF1958cf48cf6c8E3E8238c20513a02",
  },
};

const EXIT_TOPIC = keccak256(toHex("Exit(address,address,uint256,address,uint256)"));
const TRANSFER_TOPIC = keccak256(toHex("Transfer(address,address,uint256)"));


// Same as /api/get-transactions: one shared key, so let the CDN absorb repeats.
const SUCCESS_CACHE_CONTROL = "public, s-maxage=15, stale-while-revalidate=30";
const RATE_LIMIT_RETRY_MS = 1200;
const MAX_RATE_LIMIT_RETRIES = 2;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const padTopic = (address: string) =>
  `0x${address.toLowerCase().slice(2).padStart(64, "0")}`;
const topicToAddress = (topic: string) => `0x${topic.slice(26)}`;

type EtherscanLog = {
  address: string;
  topics: string[];
  data: string;
  timeStamp: string; // hex
  transactionHash: string;
  logIndex: string;
};

async function getLogs(params: Record<string, string>): Promise<EtherscanLog[]> {
  const apiUrl = `${ETHERSCAN_API}?${new URLSearchParams({
    chainid: "1",
    module: "logs",
    action: "getLogs",
    fromBlock: "0",
    toBlock: "latest",
    page: "1",
    offset: "1000",
    ...params,
    apikey: API_KEY,
  })}`;
  // Etherscan's rate limit is per second and this route makes two calls, so
  // wait and retry that case a couple of times.
  let data: any;
  for (let attempt = 0; ; attempt++) {
    data = await (await fetch(apiUrl, { cache: "no-store" })).json();
    const rateLimited =
      data.status === "0" &&
      typeof data.result === "string" &&
      /rate limit/i.test(data.result);
    if (!rateLimited || attempt >= MAX_RATE_LIMIT_RETRIES) break;
    await new Promise((resolve) =>
      setTimeout(resolve, RATE_LIMIT_RETRY_MS * (attempt + 1)),
    );
  }
  if (data.status === "0" && data.message === "No records found") return [];
  if (data.status !== "1" || !Array.isArray(data.result)) {
    const reason = typeof data.result === "string" ? `: ${data.result}` : "";
    throw new Error(`${data.message || "Etherscan getLogs failed"}${reason}`);
  }
  return data.result;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address");
  const vaultName = searchParams.get("vault");
  if (!vaultName || !Object.prototype.hasOwnProperty.call(vaults, vaultName)) {
    return NextResponse.json({ message: "Invalid vault" }, { status: 400 });
  }
  if (!address || !EVM_ADDRESS.test(address)) {
    return NextResponse.json({ message: "Invalid address" }, { status: 400 });
  }
  const vault = vaults[vaultName];
  const user = padTopic(address);

  try {
    // One after the other: the shared key allows only a few calls per second.
    const exitLogs = await getLogs({
      address: vault.boringVault,
      topic0: EXIT_TOPIC,
      topic3: user,
      topic0_3_opr: "and",
    });
    const mintLogs = await getLogs({
      topic0: TRANSFER_TOPIC,
      topic1: user,
      topic2: padTopic(vault.depositAndBridge),
      topic0_1_opr: "and",
      topic1_2_opr: "and",
    });

    const items: MintActivityItem[] = [
      ...exitLogs.map((log) => {
        const [amount, shares] = decodeAbiParameters(
          [{ type: "uint256" }, { type: "uint256" }],
          log.data as `0x${string}`,
        );
        return {
          kind: "redeem" as const,
          hash: log.transactionHash,
          timestamp: Number(log.timeStamp),
          asset: topicToAddress(log.topics[2]),
          amount: amount.toString(),
          shares: shares.toString(),
        };
      }),
      ...mintLogs.map((log) => ({
        kind: "mint" as const,
        hash: log.transactionHash,
        timestamp: Number(log.timeStamp),
        asset: log.address,
        amount: BigInt(log.data).toString(),
      })),
    ].sort((a, b) => b.timestamp - a.timestamp);

    return NextResponse.json(items, {
      headers: { "Cache-Control": SUCCESS_CACHE_CONTROL },
    });
  } catch (error) {
    console.error("Error fetching mint activity:", error);
    return NextResponse.json(
      { message: "Internal Server Error" },
      { status: 500 },
    );
  }
}
