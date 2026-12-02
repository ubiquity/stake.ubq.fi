import { describe, expect, it } from "bun:test";

import { receiptOutcomeAction, statusMessageReducer, type StatusMessageAction } from "../src/context/status-message";

type StatusMessageState = { successMessage: string | null; errorMessage: string | null };

const applyActions = (actions: StatusMessageAction[]): StatusMessageState =>
  actions.reduce<StatusMessageState>((state, action) => statusMessageReducer(state, action), { successMessage: null, errorMessage: null });

describe("receiptOutcomeAction", () => {
  it("routes a reverted receipt to the error channel so clearing the status retires the revert notice", () => {
    expect(receiptOutcomeAction("reverted")).toEqual({ type: "setError", message: "Transaction reverted" });
  });

  it("keeps successful receipts on the success channel with the caller-provided message", () => {
    expect(receiptOutcomeAction("success", "Staked and claimed rewards successfully")).toEqual({
      type: "setSuccess",
      message: "Staked and claimed rewards successfully",
    });
    expect(receiptOutcomeAction("success")).toEqual({ type: "setSuccess", message: "Transaction confirmed" });
  });
});

describe("status-message revert lifecycle", () => {
  it("#44 clearing the status after a revert leaves no stale revert notice on the success channel", () => {
    const afterRevert = applyActions([receiptOutcomeAction("reverted")]);
    expect(afterRevert).toEqual({ successMessage: null, errorMessage: "Transaction reverted" });

    // Staking actions and wallet changes clear the channel before the next step.
    const afterClear = applyActions([receiptOutcomeAction("reverted"), { type: "clear" }]);
    expect(afterClear).toEqual({ successMessage: null, errorMessage: null });

    // The next pending action reports a success message and must not render next to a stale revert.
    const afterNextAction = applyActions([
      receiptOutcomeAction("reverted"),
      { type: "clear" },
      { type: "setSuccess", message: "Confirm the transaction in your wallet" },
    ]);
    expect(afterNextAction).toEqual({ successMessage: "Confirm the transaction in your wallet", errorMessage: null });
  });
});
