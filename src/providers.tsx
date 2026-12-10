import type { ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { QueryProvider } from "./context/query-provider";
import { wagmiConfig } from "./wallet/config";

/**
 * Wallet + query providers, kept out of the entry chunk on purpose.
 *
 * `main.tsx` dynamic-imports this module only after the RPC runtime is
 * ready (the wagmi config resolves RPC endpoints at import time), so
 * `wagmi` / `viem` / `@tanstack/react-query` never land in the bootstrap
 * chunk. See ubiquity/stake.ubq.fi#7 (Bundle Performance Split).
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryProvider>{children}</QueryProvider>
    </WagmiProvider>
  );
}
