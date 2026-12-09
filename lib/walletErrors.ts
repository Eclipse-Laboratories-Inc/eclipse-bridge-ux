import { WRONG_NETWORK_MESSAGE } from "./eclipseSend";

/**
 * Wallets do not always reject with an `Error`: Backpack and others throw
 * plain objects such as `{ code: 4001, message: "User rejected the request." }`,
 * sometimes nested under `error`, `cause` or `data`. `String(error)` turns
 * those into "[object Object]", so read the message out of them instead.
 */
export function walletErrorMessage(error: unknown, depth = 0): string {
  if (error == null || depth > 4) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);

  const value = error as Record<string, unknown>;
  for (const key of ["message", "reason", "shortMessage", "details"]) {
    const text = value[key];
    if (typeof text === "string" && text.trim()) return text;
  }
  for (const key of ["error", "cause", "data", "originalError"]) {
    const nested = walletErrorMessage(value[key], depth + 1);
    if (nested) return nested;
  }
  try {
    const json = JSON.stringify(error);
    return json && json !== "{}" ? json : "";
  } catch {
    return "";
  }
}

const REJECTION_CODES = new Set([4001, "ACTION_REJECTED", "USER_REJECTED"]);

function rejectionCode(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) return false;
  const value = error as Record<string, unknown>;
  if (REJECTION_CODES.has(value.code as never)) return true;
  return ["error", "cause", "data", "originalError"].some((key) =>
    rejectionCode(value[key], depth + 1),
  );
}

export const REJECTED_IN_WALLET =
  "You rejected the transaction in your wallet. Nothing was sent.";

/** True when the user declined the request in the wallet. */
export function isUserRejection(error: unknown): boolean {
  if (rejectionCode(error)) return true;
  return /reject|denied|declin|cancel/i.test(walletErrorMessage(error));
}

/**
 * One line for the user: a rejection in the wallet, or `failure` with the
 * wallet's or network's own reason.
 */
export function describeWalletError(error: unknown, failure: string): string {
  if (isUserRejection(error)) return REJECTED_IN_WALLET;
  const message = walletErrorMessage(error);
  // Already a complete instruction for the user.
  if (message === WRONG_NETWORK_MESSAGE) return message;
  return message
    ? `${failure}: ${message.slice(0, 160)}`
    : `${failure}. Please try again.`;
}
