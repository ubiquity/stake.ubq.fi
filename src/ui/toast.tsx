import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createToastStore, type ToastStore } from "./toast-store";

const ToastContext = createContext<ToastStore | null>(null);

export function useToast() {
  const store = useContext(ToastContext);
  if (!store) throw new Error("useToast must be used within ToastProvider");
  return store;
}

function ToastViewport({ store }: { store: ToastStore }) {
  const toasts = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  if (typeof document === "undefined") return null;

  return createPortal(
    <section className="toast-viewport" aria-label="Notifications">
      {toasts.map(({ id, message, variant }) => (
        <div key={id} className={`toast toast-${variant}`} role={variant === "error" ? "alert" : "status"}>
          <div>
            <strong className="toast-label">{variant}</strong>
            <span>{message}</span>
          </div>
          <button type="button" className="toast-dismiss" aria-label="Dismiss notification" onClick={() => store.dismiss(id)}>
            ×
          </button>
        </div>
      ))}
    </section>,
    document.body
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createToastStore);
  useEffect(() => () => store.clear(), [store]);

  return (
    <ToastContext.Provider value={store}>
      {children}
      <ToastViewport store={store} />
    </ToastContext.Provider>
  );
}
