import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { UserConfig } from "vite";

/**
 * Split the heavy third-party dependencies into long-lived vendor chunks so
 * the application chunks stay small and the vendors can be cached
 * independently across deploys. See ubiquity/stake.ubq.fi#7 (Bundle
 * Performance Split).
 *
 * - `react-vendor`: react, react-dom and scheduler (rendering runtime).
 * - `query-vendor`: @tanstack/react-query (data fetching).
 * - `wallet-vendor`: wagmi, viem and @wagmi/* (wallet + chain clients).
 *
 * Everything else keeps Rollup's default chunking (entry + dynamic imports
 * for the providers and the app, see `src/main.tsx`).
 */
function vendorChunk(id: string): string | undefined {
  const marker = "node_modules/";
  const index = id.lastIndexOf(marker);
  if (index === -1) return undefined;
  const rest = id.slice(index + marker.length);
  const pkg = rest.startsWith("@") ? rest.split("/").slice(0, 2).join("/") : rest.split("/")[0];
  if (pkg === "react" || pkg === "react-dom" || pkg === "scheduler") return "react-vendor";
  if (pkg === "@tanstack/react-query") return "query-vendor";
  if (pkg === "wagmi" || pkg === "viem" || pkg.startsWith("@wagmi/")) return "wallet-vendor";
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  css: {
    devSourcemap: true,
  },
  build: {
    cssCodeSplit: false,
    outDir: "dist",
    rollupOptions: {
      output: {
        manualChunks: vendorChunk,
      },
    },
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["secp256k1"],
    esbuildOptions: {
      define: {
        global: "globalThis",
      },
    },
  },
}) as UserConfig;
