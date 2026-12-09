import { Connection } from "@solana/web3.js";

// Most Eclipse wallets do not tell the page which network they are set to, and
// Wallet Standard does not help: Backpack and Nightly list only `solana:*`
// chains whichever network they are on. Two wallets expose it themselves (read
// from their injected scripts):
//
// - Backpack: `window.backpack.solana.connection` is the RPC connection of the
//   network selected in the extension (an Eclipse RPC on Eclipse, a Solana RPC
//   proxy on Solana). `connect({ chainGenesisHash })` switches it.
// - Nightly: `window.nightly.solana.genesisHash` is the genesis hash
//   of the selected network. `changeNetwork({ genesisHash })` switches it.
//
// For any other wallet the network is unknown.
export type NetworkAwareWallet = "backpack" | "nightly";

export function networkAwareWallet(
  walletKey: string | undefined,
): NetworkAwareWallet | undefined {
  if (walletKey?.includes("backpack")) return "backpack";
  if (walletKey?.includes("nightly")) return "nightly";
  return undefined;
}

type RpcConnection = {
  rpcEndpoint?: string;
  getGenesisHash?: () => Promise<string>;
};

function injected(): any {
  return typeof window === "undefined" ? undefined : (window as any);
}

function backpackConnection(): RpcConnection | undefined {
  const backpack = injected()?.backpack;
  let connection: RpcConnection | undefined;
  try {
    // Backpack's `connection` getter throws "wallet not connected" until the
    // page has connected.
    connection = backpack?.solana?.connection ?? backpack?.connection;
  } catch {
    return undefined;
  }
  return connection?.rpcEndpoint ? connection : undefined;
}

function nightlyGenesisHash(): string | undefined {
  // `genesisHash` is Nightly's documented getter
  // (docs.nightly.app/docs/solana/solana/change_network); it reads
  // `chainInfo.genesisHash`.
  const solana = injected()?.nightly?.solana;
  const hash = solana?.genesisHash ?? solana?.chainInfo?.genesisHash;
  return typeof hash === "string" && hash ? hash : undefined;
}

/**
 * A cheap value that changes when the wallet switches network: Backpack's RPC
 * endpoint, Nightly's genesis hash. Undefined while the wallet cannot tell.
 */
export function readWalletNetworkMarker(
  wallet: NetworkAwareWallet,
): string | undefined {
  return wallet === "backpack"
    ? backpackConnection()?.rpcEndpoint
    : nightlyGenesisHash();
}

// Genesis hashes never change for an endpoint, so look each one up once.
const genesisHashes = new Map<string, Promise<string | null>>();

function lookUpGenesisHash(
  endpoint: string,
  query: () => Promise<string>,
): Promise<string | null> {
  let hash = genesisHashes.get(endpoint);
  if (!hash) {
    hash = query().catch(() => {
      // Do not cache a failure: try again on the next check.
      genesisHashes.delete(endpoint);
      return null;
    });
    genesisHashes.set(endpoint, hash);
  }
  return hash;
}

export function getGenesisHash(endpoint: string): Promise<string | null> {
  return lookUpGenesisHash(endpoint, () =>
    new Connection(endpoint).getGenesisHash(),
  );
}

async function walletGenesisHash(
  wallet: NetworkAwareWallet,
): Promise<string | null> {
  if (wallet === "nightly") return nightlyGenesisHash() ?? null;

  const connection = backpackConnection();
  if (!connection) return null;
  const endpoint = connection.rpcEndpoint!;
  // Ask through the wallet's own connection first: its RPC (for example the
  // Solana proxy) may not accept requests from our page.
  return lookUpGenesisHash(endpoint, async () => {
    try {
      if (connection.getGenesisHash) return await connection.getGenesisHash();
    } catch {
      // fall through to our own connection
    }
    return new Connection(endpoint).getGenesisHash();
  });
}

/**
 * Whether the wallet is set to the network behind `eclipseRpc`; undefined when
 * we cannot tell (not connected yet, or a lookup failed).
 */
export async function isWalletOnNetwork(
  wallet: NetworkAwareWallet,
  eclipseRpc: string,
): Promise<boolean | undefined> {
  const [walletHash, appHash] = await Promise.all([
    walletGenesisHash(wallet),
    getGenesisHash(eclipseRpc),
  ]);
  if (!walletHash || !appHash) return undefined;
  return walletHash === appHash;
}

/**
 * Asks the wallet to switch to the network behind `eclipseRpc`. The wallet shows
 * its own prompt; this rejects if the user declines.
 */
export async function requestWalletNetwork(
  wallet: NetworkAwareWallet,
  eclipseRpc: string,
): Promise<void> {
  const genesisHash = await getGenesisHash(eclipseRpc);
  if (!genesisHash) throw new Error("Could not read the Eclipse network.");
  if (wallet === "backpack") {
    // Backpack trims the hash to the length it keys networks by.
    await injected()?.backpack?.solana?.connect({
      chainGenesisHash: genesisHash,
    });
  } else {
    await injected()?.nightly?.solana?.changeNetwork({ genesisHash });
  }
}

/**
 * Call before asking the wallet to sign: if the wallet tells us it is on
 * another network, ask it to switch to the one behind `eclipseRpc`.
 *
 * For Backpack this is what `signTransaction(tx, key, connection,
 * { chainGenesisHash })` does inside; doing it here covers every signing path
 * (and Nightly, which ignores the Wallet Standard `chain` input). Signing works
 * either way, since we send through our own Eclipse RPC, so a declined switch
 * does not stop the transaction: the wallet then previews it against the wrong
 * network.
 */
export async function ensureWalletOnNetwork(
  walletKey: string | undefined,
  eclipseRpc: string,
): Promise<void> {
  const wallet = networkAwareWallet(walletKey);
  if (!wallet) return;
  try {
    if ((await isWalletOnNetwork(wallet, eclipseRpc)) === false) {
      await requestWalletNetwork(wallet, eclipseRpc);
    }
  } catch (error) {
    console.warn("The wallet did not switch to the Eclipse network", error);
  }
}
