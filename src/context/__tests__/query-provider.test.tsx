import { describe, expect, it, mock } from "bun:test";
import { act, renderHook, screen } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ToastProvider } from "../../ui/toast";
import { RPC_READ_ERROR_MESSAGE } from "../../utils/transaction-feedback";
import { QueryProvider } from "../query-provider";

const wrapper = ({ children }: { children: ReactNode }) => (
  <ToastProvider>
    <QueryProvider>{children}</QueryProvider>
  </ToastProvider>
);

describe("query error feedback", () => {
  it("collapses simultaneous RPC failures into one actionable notice", async () => {
    const { result } = renderHook(() => useQueryClient(), { wrapper });
    const queryFn = () => Promise.reject(new Error("Verbose RPC internals"));
    await act(async () => {
      await Promise.all(
        ["pool", "balance", "rewards"].map((key) => result.current.fetchQuery({ queryKey: [key], queryFn, retry: false }).catch(() => undefined))
      );
    });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toContain(RPC_READ_ERROR_MESSAGE);
    expect(screen.getByRole("alert").textContent).not.toContain("Verbose RPC internals");
    result.current.clear();
  });

  it("does not notify for transient failures recovered by Query retries", async () => {
    const { result } = renderHook(() => useQueryClient(), { wrapper });
    const queryFn = mock()
      .mockRejectedValueOnce(new Error("Temporary RPC failure"))
      .mockResolvedValueOnce("loaded");
    await act(async () => {
      const data = await result.current.fetchQuery({ queryKey: ["retry"], queryFn, retry: 1, retryDelay: 0 });
      expect(data).toBe("loaded");
    });
    expect(queryFn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
    result.current.clear();
  });
});
