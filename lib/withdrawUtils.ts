import * as anchor from "@project-serum/anchor";
import { Program, Provider } from "@coral-xyz/anchor";
import { CanonicalBridge } from "./canonical_bridge";
import { Connection, PublicKey } from "@solana/web3.js";
import { signAndSendOnEclipse } from "./eclipseSend";
import testnet_idl from "./canonical_bridge_testnet.json";
import mainnet_idl from "./canonical_bridge.json";
const LosslessJSON = require("lossless-json");

export async function withdrawEthereum(
  wallet: any,
  receiver: string,
  eclipseRpc: string,
  configAccount: string,
  relayer: string,
  programId: string,
  amount: number,
  // Dynamic wallet key: lets Backpack and Nightly be moved to Eclipse first.
  walletKey?: string,
) {
  const signer = await wallet;
  const connection = new Connection(eclipseRpc);
  const provider = new anchor.AnchorProvider(connection, signer, {
    preflightCommitment: "processed",
  });
  anchor.setProvider(provider);

  const idl =
    programId === "br1xwubggTiEZ6b7iNZUwfA3psygFfaXGfZ1heaN9AW"
      ? mainnet_idl
      : testnet_idl;
  const program = new Program<CanonicalBridge>(
    idl as CanonicalBridge,
    provider as Provider,
  );
  const bridgeProgram = new PublicKey(programId);

  const randomNonce = Math.floor(Math.random() * 10 ** 12);
  const [withdrawalReceiptPda, _withdrawalReceiptPdaBump] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("withdrawal"),
        new anchor.BN(randomNonce).toArrayLike(Buffer, "le", 8),
      ],
      bridgeProgram,
    );

  try {
    const tx = await program.methods
      .withdraw(
        receiver,
        new anchor.BN(randomNonce),
        new anchor.BN(10 ** 9 * amount),
      )
      .accounts({
        withdrawer: signer.publicKey.toBase58(),
        //@ts-ignore
        config: configAccount, // HARDCODED CONFIG ACCOUNT
        withdrawalReceipt: withdrawalReceiptPda,
        relayer: relayer, // HARDCODED RELAYER ACCOUNT
      })
      .transaction();

    // Build with Anchor but sign and send ourselves: `.rpc()` lets the wallet
    // sign for whatever network it is set to. signAndSendOnEclipse moves
    // Backpack and Nightly to Eclipse first, refuses a signature made for
    // another network, and sends through our Eclipse RPC.
    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    // From the address, not the wallet's own key object: a wallet may hand
    // over a PublicKey from its own copy of web3.js.
    tx.feePayer = new PublicKey(signer.publicKey.toBase58());
    tx.recentBlockhash = blockhash;
    const { signature } = await signAndSendOnEclipse(
      connection,
      signer,
      tx,
      walletKey,
    );
    await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight },
      "confirmed",
    );

    return signature;
  } catch (error) {
    console.error("Transaction Error:", error);
    throw error;
  }
}

export enum WithdrawStatus {
  UNKNOWN = "Unknown",
  PROCESSING = "Processing",
  PENDING = "Pending",
  CLOSED = "Closed",
}

export interface Message {
  from: number[];
  destination: string;
  amount_wei: string;
  withdraw_id: BigInt;
  fee_receiver: string;
  fee_wei: string;
}

export interface MessageEntry {
  sender: string;
  message: Message;
  message_hash: number[];
  start_time: string;
  bridge: string; // Contract address for this withdrawal
}

export type Status = "Closed" | "Pending" | "Processing";
export type WithdrawObject = [MessageEntry, Status];

export async function getWithdrawalsByAddress(
  address: string,
  withdrawApi: string,
  legacyAddress: string, // V1 contract address for backward compatibility
): Promise<WithdrawObject[]> {
  // No wallet connected yet: `${withdrawApi}/` hits the API root, which returns 503.
  if (!withdrawApi || !address) {
    return [];
  }

  const response = await fetch(`${withdrawApi}/${address}`);
  if (!response.ok) {
    throw new Error(`HTTP Error: ${response.status}`);
  }

  const serverData = LosslessJSON.parse(await response.text());
  const result = parseWithdrawData(serverData, legacyAddress);
  result.reverse();
  return result;
}

export async function getWithdrawalPda(
  bridgeProgram: string,
  withdrawalId: BigInt,
): Promise<PublicKey | null> {
  try {
    const programPublicKey = new PublicKey(bridgeProgram);
    const withdrawalNonce = new anchor.BN(withdrawalId.toString());

    const [withdrawalPda, _] = PublicKey.findProgramAddressSync(
      [Buffer.from("withdrawal"), withdrawalNonce.toArrayLike(Buffer, "le", 8)],
      programPublicKey,
    );
    return withdrawalPda;
  } catch (error) {
    console.error("Error while getting nonce or deriving PDA:", error);
    return null;
  }
}

function parseWithdrawData(data: any[], legacyAddress: string): WithdrawObject[] {
  return data.map((entry) => {
    // Check if this is the new V2 format (object with bridge and auth properties)
    if (entry.bridge && entry.auth) {
      // New V2 format: { bridge, auth: { sender, message, message_hash, start_time }, status }
      const message: Message = {
        from: entry.auth.message.from,
        destination: entry.auth.message.destination,
        amount_wei: entry.auth.message.amount_wei,
        withdraw_id: BigInt(entry.auth.message.withdraw_id),
        fee_receiver: entry.auth.message.fee_receiver,
        fee_wei: entry.auth.message.fee_wei,
      };

      const messageEntry: MessageEntry = {
        sender: entry.auth.sender,
        message,
        message_hash: entry.auth.message_hash,
        start_time: entry.auth.start_time,
        bridge: entry.bridge,
      };

      return [messageEntry, entry.status as Status];
    } else {
      // Old V1 format: [entry, status] where entry has direct properties
      const message: Message = {
        from: entry[0].message.from,
        destination: entry[0].message.destination,
        amount_wei: entry[0].message.amount_wei,
        withdraw_id: BigInt(entry[0].message.withdraw_id),
        fee_receiver: entry[0].message.fee_receiver,
        fee_wei: entry[0].message.fee_wei,
      };

      const messageEntry: MessageEntry = {
        sender: entry[0].sender,
        message,
        message_hash: entry[0].message_hash,
        start_time: entry[0].start_time,
        bridge: legacyAddress, // Use config address for V1 backward compatibility
      };

      return [messageEntry, entry[1] as Status];
    }
  });
}

export function byteArrayToHex(byteArray: number[]): string {
  return byteArray.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function convertLosslessToNumbers(losslessNumbers: any[]): number[] {
  return losslessNumbers.map((item) => {
    if (typeof item === "object" && typeof item.value === "string") {
      return parseFloat(item.value);
    } else if (typeof item === "number") {
      return item;
    } else {
      throw new Error(
        "Invalid item in array: Expected LosslessNumber or number",
      );
    }
  });
}
