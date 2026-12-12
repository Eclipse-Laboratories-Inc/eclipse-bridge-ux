import { useEffect, useRef } from "react";
import { ethers } from "ethers";
import { toast } from "react-toastify";
import { useTransaction } from "../TransactionPool";
import { useWallets } from "@/app/hooks/useWallets";
import { useNetwork } from "@/app/contexts/NetworkContext";
import { isAuthFlowOpen } from "../EclipseNetworkHint";
import { Notification } from "../GasStation/Notification";

const TOAST_ID = "claimable-withdrawal-reminder";
// Dynamic's modal and the ToS dialog are not React state we can watch, so check
// them on a timer, as WalletNetworkWarning does.
const CHECK_INTERVAL_MS = 2000;
// After the user closes the reminder (or opens Activity), stay quiet about the
// same withdrawals for this long; a new claimable withdrawal shows it at once.
const REMIND_AGAIN_MS = 24 * 60 * 60 * 1000;

type Seen = { ids: string[]; at: number };

const storageKey = (network: string, address: string) =>
  `claimReminder:${network}:${address.toLowerCase()}`;

function readSeen(key: string): Seen | null {
  try {
    const seen = JSON.parse(localStorage.getItem(key) ?? "null");
    return seen && Array.isArray(seen.ids) && typeof seen.at === "number"
      ? seen
      : null;
  } catch {
    return null;
  }
}

function writeSeen(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ ids, at: Date.now() }));
  } catch {
    // Storage full or blocked: the reminder just comes back next visit.
  }
}

/**
 * Reminds the user, away from the Activity tab, that they have withdrawals
 * ready to claim on Ethereum. A toast, not a modal, so it never blocks what
 * the user is doing; it waits while another dialog is open.
 */
export function ClaimableWithdrawalReminder({
  isActivityTab,
  isDialogOpen,
  onView,
}: {
  isActivityTab: boolean;
  /** One of this page's own dialogs is open (confirm, third-party bridges). */
  isDialogOpen: boolean;
  onView: () => void;
}) {
  const { withdrawals } = useTransaction();
  const { evmWallet } = useWallets();
  const { selectedOption } = useNetwork();
  const address = evmWallet?.address;

  const claimable = (withdrawals ?? []).filter((w) => w[1] === "Pending");
  // A string, so the effects below run only when the set of ids changes.
  const idsKey = claimable
    .map((w) => w[0].message.withdraw_id.toString())
    .sort()
    .join(",");
  const totalWei = claimable.reduce(
    (sum, w) => sum.add(w[0].message.amount_wei),
    ethers.BigNumber.from(0),
  );
  const total = parseFloat(ethers.utils.formatEther(totalWei)).toFixed(3);

  const onViewRef = useRef(onView);
  onViewRef.current = onView;

  // Opening Activity shows the user their claimable withdrawals: count that as
  // seen, so going back to Bridge doesn't bring the reminder up again.
  useEffect(() => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (isActivityTab && address && ids.length) {
      writeSeen(storageKey(selectedOption, address), ids);
    }
  }, [isActivityTab, address, selectedOption, idsKey]);

  useEffect(() => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (!address || !ids.length || isActivityTab) {
      toast.dismiss(TOAST_ID);
      return;
    }
    const key = storageKey(selectedOption, address);
    const seen = readSeen(key);
    const hasNew = !seen || ids.some((id) => !seen.ids.includes(id));
    if (!hasNew && Date.now() - seen.at < REMIND_AGAIN_MS) {
      toast.dismiss(TOAST_ID);
      return;
    }

    const close = () => {
      writeSeen(key, ids);
      toast.dismiss(TOAST_ID);
    };
    const content = (
      <Notification
        type={undefined}
        title={
          ids.length === 1
            ? `You have a withdrawal of ${total} ETH ready to claim.`
            : `You have ${ids.length} withdrawals (${total} ETH) ready to claim.`
        }
        classNames="bg-black"
        stackOnPhone
      >
        <div className="flex items-center gap-[10px] sm:ml-[6px] shrink-0">
          <button
            className="rounded-[40px] bg-[#A1FEA0] px-[12px] py-[4px] text-[14px] font-medium text-black"
            onClick={(event) => {
              event.stopPropagation();
              toast.dismiss(TOAST_ID);
              onViewRef.current();
            }}
          >
            View
          </button>
          <button
            aria-label="Close"
            className="px-[4px] text-[18px] leading-none text-[#ffffff80] hover:text-white"
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
          >
            ✕
          </button>
        </div>
      </Notification>
    );

    if (toast.isActive(TOAST_ID)) {
      toast.update(TOAST_ID, { render: content });
      return;
    }
    if (isDialogOpen) return;

    // Show once nothing else is in the way: Dynamic's modal covers toasts and
    // swallows clicks on them, and the ToS dialog must be accepted first.
    const blocked = () =>
      isAuthFlowOpen() || localStorage.getItem("tosAccepted") !== "true";
    const show = () =>
      toast(content, {
        toastId: TOAST_ID,
        autoClose: false,
        closeOnClick: false,
        closeButton: false,
      });
    if (!blocked()) {
      show();
      return;
    }
    const timer = window.setInterval(() => {
      if (blocked()) return;
      window.clearInterval(timer);
      show();
    }, CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [address, selectedOption, idsKey, total, isActivityTab, isDialogOpen]);

  // Leaving the page (or the component) takes the reminder with it.
  useEffect(() => () => toast.dismiss(TOAST_ID), []);

  return null;
}
