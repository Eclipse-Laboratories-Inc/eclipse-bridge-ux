import type { Wallet } from "@dynamic-labs/sdk-react-core";
import { toast } from "react-toastify";
import { Notification } from "./GasStation/Notification";

// Eclipse wallets (Backpack, Nightly, OKX, ...) are multichain wallets that use
// the same connector on Solana and Eclipse, and they do not tell the page which
// network they are set to. So we cannot warn about a wallet left on Solana; we
// remind the user to check it instead.
export const ECLIPSE_NETWORK_HINT =
  "Make sure your wallet is set to the Eclipse network, not Solana.";

export function showEclipseNetworkHint() {
  toast(
    <Notification
      type={undefined}
      title={ECLIPSE_NETWORK_HINT}
      classNames="bg-black"
    />,
    { autoClose: 8000, toastId: "eclipse-network-hint" },
  );
}

// Dynamic also calls handleConnectedWallet when it restores wallets on page
// load (and `onWalletAdded` never fires in connect-only mode), so only remind
// while the user is in the connect flow.
let authFlowOpen = false;
// When the user last connected an Eclipse wallet through the connect flow.
let eclipseConnectedAt = 0;

export function connectedEclipseWalletWithin(ms: number): boolean {
  return Date.now() - eclipseConnectedAt < ms;
}

export function setAuthFlowOpen(open: boolean) {
  authFlowOpen = open;
}

// Dynamic's modal sits above every toast (z-index 2147483647), so a toast with
// a button shown while it is open cannot be clicked.
export function isAuthFlowOpen(): boolean {
  return authFlowOpen;
}

export async function remindEclipseNetworkOnConnect(
  wallet: Partial<Wallet>,
): Promise<boolean> {
  if (authFlowOpen && wallet.chain === "SOL") {
    eclipseConnectedAt = Date.now();
    showEclipseNetworkHint();
  }
  return true;
}
