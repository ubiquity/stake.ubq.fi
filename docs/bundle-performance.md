# Bundle performance split (issue #7)

Production build (`bun run build`, Vite) before/after adding
`build.rollupOptions.output.manualChunks` vendor splitting in `vite.config.ts`
(react/react-dom, @tanstack/react-query, wagmi/viem).

## Before

| chunk | size | gzip |
| --- | ---: | ---: |
| index (main) | 235.35 kB | 74.46 kB |
| App (lazy) | 309.11 kB | 93.42 kB |
| config (lazy) | 60.90 kB | 19.64 kB |
| ccip | 2.67 kB | 1.27 kB |

## After

| chunk | size | gzip |
| --- | ---: | ---: |
| index (main, app code) | 13.43 kB | 5.69 kB |
| App (lazy, app code) | 73.76 kB | 20.82 kB |
| config (lazy) | 0.90 kB | 0.54 kB |
| vendor-react | 193.82 kB | 60.54 kB |
| vendor-wallet (wagmi/viem) | 289.70 kB | 89.43 kB |
| vendor-query | 34.87 kB | 10.31 kB |

Non-vendor application JS is now ~26.5 kB gzip in total (target: main
non-vendor chunk < 140 kB gzip). Vendor code lives in stable, separately
cacheable chunks, so application changes no longer invalidate the
react/wallet/query bundles. No dependencies added; no dynamic imports changed.

Validation: `bun run build` succeeds; `bun test` passes (87 tests).
