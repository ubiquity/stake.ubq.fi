import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { createToastStore, type ToastStore } from "../src/ui/toast-store";
import { RPC_READ_ERROR_MESSAGE, runTransaction, getErrorMessage } from "../src/utils/transaction-feedback";

describe("transaction feedback", () => {
  let store: ToastStore;
  beforeEach(() => {
    store = createToastStore();
  });
  afterEach(() => store.clear());

  it.each(["Approval", "Stake", "Unstake", "Reward claim"])("shows %s pending then success, waiting for only one receipt", async (label) => {
    let confirm!: (receipt: { status: "success" }) => void;
    const receipt = new Promise<{ status: "success" }>((resolve) => {
      confirm = resolve;
    });
    const waitForReceipt = mock(() => receipt);
    const onComplete = mock();
    const task = runTransaction({
      toast: store.toast,
      label,
      successMessage: `${label} completed`,
      submit: () => Promise.resolve("0xabc" as const),
      waitForReceipt,
      onComplete,
    });
    const id = store.getSnapshot()[0].id;
    expect(store.getSnapshot()[0].message).toContain("confirm in your wallet");
    await Promise.resolve();
    expect(store.getSnapshot()[0].message).toContain("Waiting for confirmation");
    expect(onComplete).not.toHaveBeenCalled();
    expect(waitForReceipt).toHaveBeenCalledTimes(1);
    confirm({ status: "success" });
    await task;
    expect(store.getSnapshot()).toEqual([{ id, message: `${label} completed`, variant: "success", duration: 5_000 }]);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("handles wallet rejection without waiting for a receipt or rejecting the action", async () => {
    const waitForReceipt = mock(() => Promise.resolve({ status: "success" as const }));
    const onComplete = mock();
    await runTransaction({
      toast: store.toast,
      label: "Approval",
      successMessage: "Approved",
      submit: () => Promise.reject(Object.assign(new Error("User rejected"), { code: 4001 })),
      waitForReceipt,
      onComplete,
    });
    expect(store.getSnapshot()[0].message).toBe("Approval failed: Request cancelled in your wallet.");
    expect(store.getSnapshot()[0].variant).toBe("error");
    expect(waitForReceipt).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("catches synchronous amount validation errors", async () => {
    await runTransaction({
      toast: store.toast,
      label: "Stake",
      successMessage: "Staked",
      submit: () => {
        throw new Error("Enter a positive amount.");
      },
      waitForReceipt: () => Promise.resolve({ status: "success" as const }),
      onComplete: () => {},
    });
    expect(store.getSnapshot()[0].message).toBe("Stake failed: Enter a positive amount.");
  });

  it("reports a reverted receipt as an error, never as success", async () => {
    await runTransaction({
      toast: store.toast,
      label: "Stake",
      successMessage: "Staked",
      submit: () => Promise.resolve("0xabc" as const),
      waitForReceipt: () => Promise.resolve({ status: "reverted" as const }),
      onComplete: () => {},
    });
    expect(store.getSnapshot()[0].variant).toBe("error");
    expect(store.getSnapshot()[0].message).toContain("reverted");
    expect(store.getSnapshot()[0].duration).toBe(5_000);
  });

  it("keeps uncertain submitted transactions visible with safe retry guidance", async () => {
    await runTransaction({
      toast: store.toast,
      label: "Reward claim",
      successMessage: "Claimed",
      submit: () => Promise.resolve("0xabc" as const),
      waitForReceipt: () => Promise.reject(new Error("RPC disconnected")),
      onComplete: () => {},
    });
    expect(store.getSnapshot()[0].variant).toBe("error");
    expect(store.getSnapshot()[0].duration).toBeNull();
    expect(store.getSnapshot()[0].message).toContain("Check your wallet before retrying");
  });

  it("handles refresh rejections without misreporting a confirmed transaction", async () => {
    await runTransaction({
      toast: store.toast,
      label: "Stake",
      successMessage: "Staked",
      submit: () => Promise.resolve("0xabc" as const),
      waitForReceipt: () => Promise.resolve({ status: "success" as const }),
      onComplete: () => Promise.reject(new Error("Refresh failed")),
    });
    expect(store.getSnapshot().map(({ variant, message }) => ({ variant, message }))).toEqual([
      { variant: "success", message: "Staked" },
      { variant: "error", message: RPC_READ_ERROR_MESSAGE },
    ]);
  });

  it("normalizes unknown and verbose errors into succinct messages", () => {
    expect(getErrorMessage({ shortMessage: "Insufficient funds.\nRPC details: …" })).toBe("Insufficient funds.");
    expect(getErrorMessage(new Error("Failure\nStack details"))).toBe("Failure");
    expect(getErrorMessage(new Error("x".repeat(300)))).toHaveLength(180);
    expect(getErrorMessage(null)).toContain("Check your wallet and try again");
  });
});
