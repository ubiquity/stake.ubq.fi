import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { UserConfig } from "vite";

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
        // Keep application modules automatic so lazy UI imports retain their own chunks.
        manualChunks(id) {
          if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) return "vendor-react";
          if (id.includes("/node_modules/@tanstack/")) return "vendor-query";
          if (/\/node_modules\/(?:wagmi|viem|@wagmi|@walletconnect|@coinbase|@reown)\//.test(id)) return "vendor-wallet";
        },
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
