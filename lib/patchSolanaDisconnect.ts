import { SolanaInjectedConnector } from "@dynamic-labs/solana";

// Fixes disconnecting an injected Solana wallet (Backpack, Nightly, ...) from our
// wallet menu with Dynamic 4.41.
//
// 1. Dynamic's Solana `endSession` gets the wallet through `getSigner()`, which
//    for injected wallets calls the extension's `connect()` when it is not
//    connected. Disconnecting fires the extension's `disconnect` event, Dynamic
//    answers it by calling `endSession` again, and that connects the extension
//    again. The wallet the user disconnected comes straight back.
// 2. That `disconnect` event can also reach Dynamic's "primary wallet
//    disconnected" handler before Dynamic has moved the primary wallet to
//    another wallet. In connect-only mode that handler logs every wallet out.
//
// So end the session by disconnecting only, and while Dynamic is ending the
// session, drop the extension's `disconnect` event: Dynamic is already removing
// the wallet. A disconnect the user starts in the extension still goes through.
const IGNORE_DISCONNECT_MS = 1000;
let patched = false;

export const patchSolanaDisconnect = () => {
  if (patched) return;
  patched = true;

  const proto = SolanaInjectedConnector.prototype as any;
  const emit = proto.emit;

  proto.emit = function (this: any, event: string, ...args: unknown[]) {
    if (event === "disconnect" && this.__endingSessionUntil > Date.now()) {
      return false;
    }
    return emit.call(this, event, ...args);
  };

  proto.endSession = async function (this: any) {
    this.setNetworkId?.(null);
    const provider = this.findProvider?.();
    // Some providers do not report `isConnected`; disconnect those anyway.
    if (provider && provider.isConnected !== false) {
      this.__endingSessionUntil = Date.now() + IGNORE_DISCONNECT_MS;
      await provider.disconnect?.();
    }
  };
};
