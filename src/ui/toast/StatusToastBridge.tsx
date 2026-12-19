/**
 * Status Toast Bridge
 * Mirrors the existing status-message context into toasts.
 * The inline status display in the dashboard stays authoritative; toasts add a
 * transient notification without changing wallet, RPC or message semantics.
 */

import { useEffect, useRef } from "react";
import { useStatusMessageState } from "../../context/status-message";
import { useToast } from "./ToastProvider";

export function StatusToastBridge() {
  const { successMessage, errorMessage } = useStatusMessageState();
  const { toast, dismiss } = useToast();
  // A status message stays set until it is replaced or cleared, so remember what
  // was already surfaced to avoid re-emitting it on unrelated provider re-renders.
  const emitted = useRef<{ success: string | null; error: string | null }>({ success: null, error: null });
  // Remember which toast each channel produced so clearing or replacing the
  // status also removes its toast. Without this, a persistent failure toast
  // (e.g. a reverted transaction) outlives the status that created it and
  // stays visible while the next action is pending.
  const trackedToastId = useRef<{ success: string | null; error: string | null }>({ success: null, error: null });

  useEffect(() => {
    if (!errorMessage) {
      emitted.current.error = null;
      if (trackedToastId.current.error) {
        dismiss(trackedToastId.current.error);
        trackedToastId.current.error = null;
      }
      return;
    }
    if (emitted.current.error === errorMessage) {
      return;
    }
    emitted.current.error = errorMessage;
    if (trackedToastId.current.error) {
      dismiss(trackedToastId.current.error);
    }
    // Errors stay until dismissed, matching the donor wiring for transaction failures.
    trackedToastId.current.error = toast(errorMessage, "error", 0);
  }, [errorMessage, toast, dismiss]);

  useEffect(() => {
    if (!successMessage) {
      emitted.current.success = null;
      if (trackedToastId.current.success) {
        dismiss(trackedToastId.current.success);
        trackedToastId.current.success = null;
      }
      return;
    }
    if (emitted.current.success === successMessage) {
      return;
    }
    emitted.current.success = successMessage;
    if (trackedToastId.current.success) {
      dismiss(trackedToastId.current.success);
    }
    trackedToastId.current.success = toast(successMessage, "success");
  }, [successMessage, toast, dismiss]);

  return null;
}
