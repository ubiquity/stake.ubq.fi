import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useToast } from "../ui/toast";
import { RPC_READ_ERROR_ID, RPC_READ_ERROR_MESSAGE } from "../utils/transaction-feedback";

export function QueryProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          // Cache-level onError runs once per failed fetch, after Query's retries.
          onError: () => toast({ id: RPC_READ_ERROR_ID, variant: "error", message: RPC_READ_ERROR_MESSAGE }),
        }),
      })
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
