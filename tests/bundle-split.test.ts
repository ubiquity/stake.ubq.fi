import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import config from "../vite.config";

/**
 * Regression tests for ubiquity/stake.ubq.fi#7 (Bundle Performance Split).
 *
 * The split is a build-time concern, so these tests guard the two things
 * that keep it working instead of running a full production build:
 *
 * 1. `manualChunks` in `vite.config.ts` routes the heavy third-party
 *    dependencies into long-lived vendor chunks.
 * 2. `src/main.tsx` never statically imports the wallet/query libraries,
 *    so they cannot leak back into the bootstrap chunk; they only load
 *    through the dynamic `src/providers.tsx` import.
 */

function getManualChunks(): (id: string) => string | undefined {
  const output = (
    config as {
      build?: { rollupOptions?: { output?: unknown } };
    }
  ).build?.rollupOptions?.output;
  const manualChunks = (output as { manualChunks?: unknown } | undefined)?.manualChunks;
  expect(typeof manualChunks).toBe("function");
  return manualChunks as (id: string) => string | undefined;
}

function readSource(relativePath: string): string {
  return readFileSync(join(import.meta.dir, "..", relativePath), "utf8");
}

describe("bundle split (issue #7)", () => {
  it("routes heavy dependencies into vendor chunks", () => {
    const manualChunks = getManualChunks();
    const cases: Array<[string, string | undefined]> = [
      ["/repo/node_modules/react/index.js", "react-vendor"],
      ["/repo/node_modules/react/jsx-runtime.js", "react-vendor"],
      ["/repo/node_modules/react-dom/client.js", "react-vendor"],
      ["/repo/node_modules/scheduler/cjs/scheduler.production.js", "react-vendor"],
      ["/repo/node_modules/@tanstack/react-query/build/modern/index.js", "query-vendor"],
      ["/repo/node_modules/wagmi/dist/esm/index.js", "wallet-vendor"],
      ["/repo/node_modules/viem/index.ts", "wallet-vendor"],
      ["/repo/node_modules/@wagmi/core/dist/esm/index.js", "wallet-vendor"],
      // App code and unrelated dependencies keep default chunking.
      ["/repo/src/App.tsx", undefined],
      ["/repo/src/wallet/config.ts", undefined],
      ["/repo/node_modules/zod/index.js", undefined],
    ];
    for (const [id, expected] of cases) {
      expect(manualChunks(id)).toBe(expected);
    }
  });

  it("keeps wallet and query libraries out of the entry chunk", () => {
    const main = readSource("src/main.tsx");
    // No static import of the heavy libraries; they only arrive through the
    // dynamic providers import below.
    expect(main).not.toMatch(/^import\s[^;]*from\s+["']wagmi["']/m);
    expect(main).not.toMatch(/^import\s[^;]*from\s+["']@tanstack\/react-query["']/m);
    expect(main).toMatch(/await import\(["']\.\/providers\.tsx["']\)/);
    expect(main).toMatch(/await import\(["']\.\/App\.tsx["']\)/);
  });

  it("wires the wallet and query providers in one lazy module", () => {
    const providers = readSource("src/providers.tsx");
    expect(providers).toMatch(/WagmiProvider/);
    expect(providers).toMatch(/QueryProvider/);
    expect(providers).toMatch(/wagmiConfig/);
    expect(providers).toMatch(/export function Providers/);
  });
});
