import { useEffect } from "react";
import { toast } from "react-toastify";
import { useNetwork } from "@/app/contexts/NetworkContext";
import { useWallets } from "@/app/hooks/useWallets";
import {
  isWalletOnNetwork,
  NetworkAwareWallet,
  networkAwareWallet,
  readWalletNetworkMarker,
  requestWalletNetwork,
} from "@/lib/walletNetwork";
import {
  connectedEclipseWalletWithin,
  isAuthFlowOpen,
} from "./EclipseNetworkHint";
import { Notification } from "./GasStation/Notification";

const TOAST_ID = "wallet-network-warning";
// Reading the wallet's network marker is free; the genesis hash is looked up
// only when the marker changes.
const CHECK_INTERVAL_MS = 2000;
// Right after the user connects, ask the wallet to switch by itself. Later (for
// example a wallet restored on page load) only warn, with a button to switch.
const AUTO_SWITCH_WINDOW_MS = 30_000;

const WALLET_NAMES: Record<NetworkAwareWallet, string> = {
  backpack: "Backpack",
  nightly: "Nightly",
};

/**
 * Keeps the connected Eclipse wallet on the app's Eclipse network, for the
 * wallets that tell us their network (see lib/walletNetwork.ts): asks the
 * wallet to switch right after it connects, and warns until it is fixed.
 */
export function WalletNetworkWarning() {
  const { solWallet } = useWallets();
  const { eclipseRpc, selectedOption } = useNetwork();
  const wallet = networkAwareWallet(solWallet?.key);
  const address = solWallet?.address;

  useEffect(() => {
    if (!wallet || !address) {
      toast.dismiss(TOAST_ID);
      return;
    }
    let cancelled = false;
    let lastMarker: string | undefined;
    let shown = false;
    let autoSwitchTried = false;
    const network = `Eclipse ${selectedOption}`;
    const name = WALLET_NAMES[wallet];

    const switchNetwork = () =>
      requestWalletNetwork(wallet, eclipseRpc).catch((error) => {
        console.warn(`${name} did not switch to ${network}`, error);
      });

    // A wallet can accept the request without switching: Backpack, for a site
    // it has already approved, answers with another network it has an account
    // on when it has none on the requested one, and shows nothing. So check the
    // result and tell the user what to do in the wallet.
    type WarningState = "idle" | "switching" | "failed";
    const renderWarning = (state: WarningState) => (
      <Notification
        type="error"
        title={
          state === "failed"
            ? `${name} did not switch. Add or select ${network} in ${name}, then try again.`
            : `Your ${name} wallet is not on ${network}.`
        }
        classNames="bg-black"
        stackOnPhone
      >
        <button
          className="sm:ml-[6px] shrink-0 rounded-[40px] bg-[#A1FEA0] px-[12px] py-[4px] text-[14px] font-medium text-black disabled:opacity-60"
          disabled={state === "switching"}
          onClick={(event) => {
            event.stopPropagation();
            switchFromWarning();
          }}
        >
          {state === "switching"
            ? "Switching…"
            : state === "failed"
              ? "Try again"
              : "Switch network"}
        </button>
      </Notification>
    );

    const switchFromWarning = async () => {
      toast.update(TOAST_ID, { render: renderWarning("switching") });
      await switchNetwork();
      if (cancelled) return;
      if ((await isWalletOnNetwork(wallet, eclipseRpc)) === true) {
        shown = false;
        toast.dismiss(TOAST_ID);
        return;
      }
      if (!cancelled && shown) {
        toast.update(TOAST_ID, { render: renderWarning("failed") });
      }
    };

    const showWarning = () => {
      shown = true;
      toast(renderWarning("idle"), {
        toastId: TOAST_ID,
        autoClose: false,
        closeOnClick: false,
      });
    };

    const check = async () => {
      const marker = readWalletNetworkMarker(wallet);
      if (marker === undefined || marker === lastMarker) return;
      const onNetwork = await isWalletOnNetwork(wallet, eclipseRpc);
      if (cancelled || onNetwork === undefined) return;
      // Only remember the marker once we know the answer, so a failed lookup
      // is retried on the next check.
      lastMarker = marker;

      if (onNetwork) {
        if (shown) {
          shown = false;
          toast.dismiss(TOAST_ID);
        }
        return;
      }
      if (!autoSwitchTried && connectedEclipseWalletWithin(AUTO_SWITCH_WINDOW_MS)) {
        autoSwitchTried = true;
        await switchNetwork();
        if (cancelled) return;
        // Check again at once: if the wallet switched, no warning is needed.
        lastMarker = undefined;
        if ((await isWalletOnNetwork(wallet, eclipseRpc)) !== false) return;
        if (cancelled) return;
        lastMarker = readWalletNetworkMarker(wallet);
      }
      if (shown) return;
      if (isAuthFlowOpen()) {
        // Dynamic's modal (for example its "wallet connected" view) covers the
        // toast and would swallow clicks on its button: check again until the
        // user closes it.
        lastMarker = undefined;
        return;
      }
      showWarning();
    };

    check();
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      toast.dismiss(TOAST_ID);
    };
  }, [wallet, address, eclipseRpc, selectedOption]);

  return null;
}
