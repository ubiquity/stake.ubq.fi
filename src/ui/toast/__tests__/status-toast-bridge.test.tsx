import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { StatusMessageProvider, useStatusMessageDispatch } from "../../../context/status-message";
import { StatusToastBridge, ToastContainer, ToastProvider } from "../index";

const REVERT_MESSAGE = "Stake reverted. Check your wallet and try again.";
const SECOND_FAILURE_MESSAGE = "Unstake failed: request cancelled in your wallet.";
const PENDING_MESSAGE = "Stake submitted. Waiting for confirmation…";
const SUCCESS_MESSAGE = "Stake confirmed.";

function BridgeHarness() {
  const dispatch = useStatusMessageDispatch();

  return (
    <div>
      <button type="button" onClick={() => dispatch({ type: "setError", message: REVERT_MESSAGE })}>
        Report revert
      </button>
      <button type="button" onClick={() => dispatch({ type: "setError", message: SECOND_FAILURE_MESSAGE })}>
        Report second failure
      </button>
      <button type="button" onClick={() => dispatch({ type: "setSuccess", message: PENDING_MESSAGE })}>
        Report pending
      </button>
      <button type="button" onClick={() => dispatch({ type: "setSuccess", message: SUCCESS_MESSAGE })}>
        Report success
      </button>
      <button type="button" onClick={() => dispatch({ type: "clear" })}>
        Clear status
      </button>
      <StatusToastBridge />
      <ToastContainer />
    </div>
  );
}

function renderHarness() {
  render(
    <StatusMessageProvider>
      <ToastProvider>
        <BridgeHarness />
      </ToastProvider>
    </StatusMessageProvider>
  );
}

describe("StatusToastBridge dismissal", () => {
  it("dismisses the reverted-transaction toast when the status clears, leaving no stale toast for the next action", async () => {
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Report revert" }));
    expect(await screen.findByText(REVERT_MESSAGE)).not.toBeNull();

    // Staking actions clear the status before submitting the next transaction.
    fireEvent.click(screen.getByRole("button", { name: "Clear status" }));
    expect(screen.queryByText(REVERT_MESSAGE)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Report pending" }));
    expect(await screen.findByText(PENDING_MESSAGE)).not.toBeNull();
    expect(screen.queryByText(REVERT_MESSAGE)).toBeNull();
  });

  it("dismisses a tracked success toast when the success channel clears", async () => {
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Report success" }));
    expect(await screen.findByText(SUCCESS_MESSAGE)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear status" }));
    expect(screen.queryByText(SUCCESS_MESSAGE)).toBeNull();
  });

  it("replaces the previous persistent failure toast instead of stacking stale failures", async () => {
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Report revert" }));
    expect(await screen.findByText(REVERT_MESSAGE)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Report second failure" }));
    expect(await screen.findByText(SECOND_FAILURE_MESSAGE)).not.toBeNull();
    expect(screen.queryByText(REVERT_MESSAGE)).toBeNull();
  });
});
