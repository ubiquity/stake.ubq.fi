import { describe, expect, it } from "bun:test";
import { anvil, mainnet } from "viem/chains";
import { http } from "wagmi";

import { MAINNET_RPC_FALLBACK_URL, RPC_FALLBACK_URLS, RPC_URL } from "../src/constants/config";
import { getResolvedRpcBaseUrl, initializeRpcRuntime, __resetRpcRuntimeForTests } from "../src/utils/rpc-runtime";
import { dynamicRpcTransport, getChainRpcUrl, getRpcTransportUrls } from "../src/wallet/config";

describe("getChainRpcUrl", () => {
  it("appends the chain id to mainnet RPC endpoints", () => {
    expect(getChainRpcUrl("https://rpc.ubq.fi", 1, false)).toBe("https://rpc.ubq.fi/1");
    expect(getChainRpcUrl("https://rpc.ubq.fi/", 1, false)).toBe("https://rpc.ubq.fi/1");
  });

  it("keeps local-node RPC endpoints raw and unsuffixed", () => {
    expect(getChainRpcUrl("http://localhost:8545", 31337, true)).toBe("http://localhost:8545");
    expect(getChainRpcUrl("http://localhost:8545/", 31337, true)).toBe("http://localhost:8545");
  });

  it("keeps query strings after the chain path", () => {
    expect(getChainRpcUrl("https://rpc.example/rpc?key=abc", 1, false)).toBe("https://rpc.example/rpc/1?key=abc");
  });
});

describe("getRpcTransportUrls", () => {
  it("returns the primary and fallback URLs with the chain suffix", () => {
    expect(
      getRpcTransportUrls(mainnet, {
        fallbackUrls: ["https://fallback.example"],
        localNode: false,
        rpcUrl: "https://primary.example",
      })
    ).toEqual(["https://primary.example/1", "https://fallback.example/1"]);
  });

  it("deduplicates a fallback that matches the primary", () => {
    expect(
      getRpcTransportUrls(mainnet, {
        fallbackUrls: [MAINNET_RPC_FALLBACK_URL],
        localNode: false,
        rpcUrl: MAINNET_RPC_FALLBACK_URL,
      })
    ).toEqual([`${MAINNET_RPC_FALLBACK_URL}/1`]);
  });

  it("skips fallback endpoints for local-node transports", () => {
    expect(
      getRpcTransportUrls(anvil, {
        fallbackUrls: [MAINNET_RPC_FALLBACK_URL],
        localNode: true,
        rpcUrl: "http://localhost:8545",
      })
    ).toEqual(["http://localhost:8545"]);
  });

  it("defaults to the resolved config primary and fallbacks", () => {
    const urls = getRpcTransportUrls(mainnet);

    expect(urls[0]).toBe(`${RPC_URL}/1`);
    for (const fallbackUrl of RPC_FALLBACK_URLS) {
      expect(urls).toContain(`${fallbackUrl}/1`);
    }
  });
});

const jsonRpcResponse = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("dynamicRpcTransport", () => {
  it("#42 passes transport factories to viem fallback and exercises the fallback entry when the primary endpoint fails", async () => {
    const requested: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.includes("primary.test")) {
        throw new TypeError("primary is down");
      }
      return jsonRpcResponse({ jsonrpc: "2.0", id: 1, result: "0x2a" });
    }) as unknown as typeof fetch;

    try {
      // Passing invoked transport results (rather than factories) to `fallback` throws
      // "fn is not a function" inside viem before any request is sent.
      const transport = dynamicRpcTransport(() => [http("https://primary.test/1", { timeout: 500 }), http("https://backup.test/1", { timeout: 500 })]);

      const result = await transport({}).request({ method: "eth_blockNumber" });

      expect(result).toBe("0x2a");
      expect(requested[0]).toContain("https://primary.test/1");
      expect(requested.some((url) => url.includes("https://backup.test/1"))).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("#43 switches to the newly selected endpoint after the client is created", async () => {
    __resetRpcRuntimeForTests();

    const requested: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      return jsonRpcResponse({ jsonrpc: "2.0", id: 1, result: "0x1" });
    }) as unknown as typeof fetch;

    try {
      // Mirrors the wiring in src/wallet/config.ts: URLs are derived from the runtime selection.
      const transport = dynamicRpcTransport(() =>
        getRpcTransportUrls(mainnet, {
          fallbackUrls: [],
          localNode: false,
          rpcUrl: getResolvedRpcBaseUrl() || RPC_URL,
        }).map((rpcUrl) => http(rpcUrl, { timeout: 500 }))
      );

      // First request happens before the health probe, against the static primary.
      await transport({}).request({ method: "eth_chainId" });
      expect(requested[0]).toBe(`${RPC_URL}/1`);

      // The probe selects a healthy fallback; the cached transport must not keep the old endpoint.
      await initializeRpcRuntime({
        candidates: ["https://slow.test", "https://selected.test"],
        expectedChainId: 1,
        localNode: false,
        fetcher: (async (input: RequestInfo | URL) => {
          const url = String(input);
          const healthy = url.includes("selected.test");
          return jsonRpcResponse({
            jsonrpc: "2.0",
            id: 1,
            result: healthy ? "0x1" : "0xa",
          });
        }) as unknown as typeof fetch,
      });

      await transport({}).request({ method: "eth_chainId" });

      expect(requested[requested.length - 1]).toBe("https://selected.test/1");
    } finally {
      globalThis.fetch = originalFetch;
      __resetRpcRuntimeForTests();
    }
  });
});
