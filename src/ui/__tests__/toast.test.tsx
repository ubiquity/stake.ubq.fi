import { describe, expect, it } from "bun:test";
import { act, fireEvent, renderHook, screen } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { ToastProvider, useToast } from "../toast";

const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <ToastProvider>{children}</ToastProvider>
  </StrictMode>
);

describe("useToast", () => {
  it("requires a provider", () => {
    expect(() => renderHook(() => useToast())).toThrow("useToast must be used within ToastProvider");
  });

  it("renders variants in a portal and permits manual dismissal", () => {
    const { result } = renderHook(() => useToast(), { wrapper });
    act(() => {
      result.current.toast({ message: "Loading data" });
      result.current.toast({ message: "Rewards claimed", variant: "success" });
      result.current.toast({ message: "Check your connection", variant: "error" });
    });
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(screen.getByRole("alert").className).toContain("toast-error");
    expect(document.body.querySelector(".toast-viewport")?.parentElement).toBe(document.body);
    fireEvent.click(screen.getByRole("alert").querySelector("button")!);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("collapses duplicates and replaces pending feedback without changing the hook API", () => {
    const { result } = renderHook(() => useToast(), { wrapper });
    const { toast } = result.current;
    let id!: string;
    act(() => {
      id = toast({ message: "Approve in wallet", duration: null });
      toast({ message: "Approve in wallet", duration: null });
    });
    expect(screen.getAllByRole("status")).toHaveLength(1);
    act(() => {
      toast({ id, message: "Approved", variant: "success" });
    });
    expect(screen.getByRole("status").textContent).toContain("Approved");
    expect(screen.getByRole("status").className).toContain("toast-success");
    expect(result.current.toast).toBe(toast);
  });

  it("cleans up the portal, notices and timers when unmounted", () => {
    const { result, unmount } = renderHook(() => useToast(), { wrapper });
    const store = result.current;
    act(() => {
      store.toast({ message: "Confirmed", variant: "success" });
    });
    unmount();
    expect(document.querySelector(".toast-viewport")).toBeNull();
    expect(store.getSnapshot()).toEqual([]);
  });
});
