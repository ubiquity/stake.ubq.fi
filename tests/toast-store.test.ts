import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { createToastStore, type ToastStore } from "../src/ui/toast-store";

describe("toast store", () => {
  let store: ToastStore;
  beforeEach(() => {
    store = createToastStore();
  });
  afterEach(() => store.clear());

  it("defaults to info and dismisses after five seconds", () => {
    const timer = spyOn(globalThis, "setTimeout");
    try {
      store.toast({ message: "Loading" });
      expect(store.getSnapshot()[0].variant).toBe("info");
      expect(timer.mock.calls[0][1]).toBe(5_000);
      (timer.mock.calls[0][0] as () => void)();
      expect(store.getSnapshot()).toEqual([]);
    } finally {
      timer.mockRestore();
    }
  });

  it("collapses duplicate content without resetting the timer or notifying again", () => {
    const timer = spyOn(globalThis, "setTimeout");
    try {
      const listener = mock();
      const unsubscribe = store.subscribe(listener);
      const id = store.toast({ message: "RPC unavailable", variant: "error" });
      const snapshot = store.getSnapshot();
      expect(store.toast({ message: "RPC unavailable", variant: "error" })).toBe(id);
      expect(store.toast({ id: "another-source", message: "RPC unavailable", variant: "error" })).toBe(id);
      expect(store.getSnapshot()).toBe(snapshot);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(timer).toHaveBeenCalledTimes(1);
      unsubscribe();
      store.dismiss(id);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      timer.mockRestore();
    }
  });

  it("replaces a pending notice in place and starts a fresh dismissal timer", () => {
    const timer = spyOn(globalThis, "setTimeout");
    try {
      const id = store.toast({ message: "Confirm in wallet", duration: null });
      expect(timer).not.toHaveBeenCalled();
      store.toast({ id, message: "Approved", variant: "success" });
      expect(store.getSnapshot()).toEqual([{ id, message: "Approved", variant: "success", duration: 5_000 }]);
      expect(timer).toHaveBeenCalledTimes(1);
      (timer.mock.calls[0][0] as () => void)();
      expect(store.getSnapshot()).toEqual([]);
    } finally {
      timer.mockRestore();
    }
  });

  it("does not schedule dismissal for persistent errors; other notices remain independent", () => {
    const timer = spyOn(globalThis, "setTimeout");
    try {
      const critical = store.toast({ message: "Start your local node", variant: "error", duration: null });
      expect(timer).not.toHaveBeenCalled();
      const success = store.toast({ message: "Claimed rewards", variant: "success" });
      store.dismiss(success);
      store.dismiss("missing");
      expect(store.getSnapshot().map((toast) => toast.id)).toEqual([critical]);
    } finally {
      timer.mockRestore();
    }
  });

  it("expires timed notices without removing persistent errors", async () => {
    const critical = store.toast({ message: "RPC unavailable", variant: "error", duration: null });
    store.toast({ message: "Confirmed", variant: "success", duration: 10 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(store.getSnapshot().map((toast) => toast.id)).toEqual([critical]);
  });

  it("keeps generated IDs distinct from caller-provided IDs", () => {
    store.toast({ id: "toast-1", message: "Critical", variant: "error", duration: null });
    const id = store.toast({ message: "Loading" });
    expect(id).not.toBe("toast-1");
    expect(store.getSnapshot()).toHaveLength(2);
  });

  it("clears timers and notices on disposal", () => {
    const clear = spyOn(globalThis, "clearTimeout");
    try {
      store.toast({ message: "Done", variant: "success" });
      clear.mockClear();
      store.clear();
      expect(clear).toHaveBeenCalledTimes(1);
      expect(store.getSnapshot()).toEqual([]);
    } finally {
      clear.mockRestore();
    }
  });
});
