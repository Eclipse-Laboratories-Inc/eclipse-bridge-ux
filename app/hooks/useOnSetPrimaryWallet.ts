import { MutableRefObject, useCallback, useEffect, useRef } from "react";
import { useDynamicContext, Wallet } from "@dynamic-labs/sdk-react-core";
import { useStableSwitchWallet } from "./useStableSwitchWallet";

// In some cases there's a race condition between connecting the wallet and having
// it available to switch to, so we poll for it.
//
// The swap widget calls this from an effect that depends on the callback, so the
// callback must keep the same identity across renders, and it must not start a
// second poll while one is running: otherwise each switch re-renders the widget,
// which calls this again, and the updates feed each other.
export const useOnSetPrimaryWallet = (
  wallets: MutableRefObject<Wallet[] | undefined>
) => {
  const switchWallet = useStableSwitchWallet();
  const { primaryWallet } = useDynamicContext();
  const primaryAddress = useRef<string | undefined>();
  const timer = useRef<ReturnType<typeof setInterval>>();

  useEffect(() => {
    primaryAddress.current = primaryWallet?.address;
  }, [primaryWallet?.address]);

  useEffect(() => () => clearInterval(timer.current), []);

  return useCallback(
    (address: string) => {
      clearInterval(timer.current);
      if (primaryAddress.current === address) {
        return;
      }

      const maxAttempts = 20;
      let attemptCount = 0;
      const poll = setInterval(async () => {
        attemptCount++;
        if (attemptCount >= maxAttempts) {
          clearInterval(poll);
          return;
        }
        const newPrimaryWallet = wallets.current?.find(
          (wallet) => wallet.address === address
        );
        if (!newPrimaryWallet || !switchWallet.current) {
          return;
        }
        // Dynamic keeps a wallet in its list for a moment after it is
        // disconnected, and the swap widget may ask for it in that window.
        // Read the extension's own flag: `wallet.isConnected()` would
        // reconnect it.
        const provider = (newPrimaryWallet.connector as any).findProvider?.();
        if (provider?.isConnected === false) {
          return;
        }
        clearInterval(poll);
        try {
          await switchWallet.current(newPrimaryWallet.id);
        } catch (e) {
          console.error("Could not switch the primary wallet", e);
        }
      }, 200);
      timer.current = poll;
    },
    [switchWallet, wallets]
  );
};
