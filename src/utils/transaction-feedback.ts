import type { ToastStore } from "../ui/toast-store";

export const RPC_READ_ERROR_MESSAGE = "Unable to load blockchain data. Check your connection and refresh to retry.";
export const RPC_READ_ERROR_ID = "rpc-read-error";

export function getErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    if ("code" in error && error.code === 4001) return "Request cancelled in your wallet.";
    const message = "shortMessage" in error && typeof error.shortMessage === "string" ? error.shortMessage : error instanceof Error ? error.message : "";
    if (message.trim()) return message.trim().split("\n")[0].slice(0, 180);
  }
  return "Something went wrong. Check your wallet and try again.";
}

export async function runTransaction({
  toast,
  label,
  successMessage,
  submit,
  waitForReceipt,
  onComplete,
}: {
  toast: ToastStore["toast"];
  label: string;
  successMessage: string;
  submit: () => Promise<`0x${string}`>;
  waitForReceipt: (hash: `0x${string}`) => Promise<{ status: "success" | "reverted" }>;
  onComplete: () => void | Promise<unknown>;
}) {
  const id = toast({ message: `${label}: confirm in your wallet.`, duration: null });
  let submitted = false;
  try {
    const hash = await submit();
    submitted = true;
    toast({ id, message: `${label} submitted. Waiting for confirmation…`, duration: null });
    const receipt = await waitForReceipt(hash);
    toast({
      id,
      variant: receipt.status === "success" ? "success" : "error",
      message: receipt.status === "success" ? successMessage : `${label} reverted. Check your wallet and try again.`,
    });
  } catch (error) {
    toast({
      id,
      variant: "error",
      message: submitted
        ? `${label}: unable to confirm the transaction. Check your wallet before retrying.`
        : `${label} failed: ${getErrorMessage(error)}`,
      duration: submitted ? null : 5_000,
    });
  } finally {
    try {
      await onComplete();
    } catch {
      // A refresh failure must not turn a confirmed transaction into a failed one.
      toast({ id: RPC_READ_ERROR_ID, variant: "error", message: RPC_READ_ERROR_MESSAGE });
    }
  }
}
