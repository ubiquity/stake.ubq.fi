export type ToastVariant = "info" | "success" | "error";

export interface ToastOptions {
  message: string;
  variant?: ToastVariant;
  id?: string;
  /** Milliseconds until dismissal; null keeps a pending or critical notice visible. */
  duration?: number | null;
}

type Toast = Required<ToastOptions>;

export function createToastStore() {
  let toasts: Toast[] = [];
  let sequence = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const emit = () => listeners.forEach((listener) => listener());

  const dismiss = (id: string) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    const next = toasts.filter((toast) => toast.id !== id);
    if (next.length === toasts.length) return;
    toasts = next;
    emit();
  };

  const toast = ({ message, variant = "info", id, duration = 5_000 }: ToastOptions) => {
    const existing = toasts.find((item) => item.id === id) ?? toasts.find((item) => item.message === message && item.variant === variant);
    let toastId = existing?.id ?? id ?? `toast-${++sequence}`;
    if (!existing && id === undefined) {
      while (toasts.some((item) => item.id === toastId)) toastId = `toast-${++sequence}`;
    }
    // Repeated errors must not extend the lifetime of an already visible notice.
    if (existing?.message === message && existing.variant === variant && existing.duration === duration) return toastId;

    clearTimeout(timers.get(toastId));
    timers.delete(toastId);
    const next = { id: toastId, message, variant, duration };
    toasts = existing ? toasts.map((item) => (item.id === toastId ? next : item)) : [...toasts, next];
    if (duration !== null) timers.set(toastId, setTimeout(() => dismiss(toastId), duration));
    emit();
    return toastId;
  };

  return {
    toast,
    dismiss,
    getSnapshot: () => toasts,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear: () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      toasts = [];
      emit();
    },
  };
}

export type ToastStore = ReturnType<typeof createToastStore>;
