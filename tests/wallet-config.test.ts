import { afterEach, describe, expect, it } from "bun:test";
import { createPublicClient } from "viem";
import { anvil, mainnet } from "viem/chains";

import { MAINNET_RPC_FALLBACK_URL, RPC_FALLBACK_URLS, RPC_URL } from "../src/constants/config";
import { __resetRpcRuntimeForTests, initializeRpcRuntime } from "../src/utils/rpc-runtime";
import { createRpcTransport, getChainRpcUrl, getRpcTransportUrls, wagmiConfig } from "../src/wallet/config";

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

describe("createRpcTransport", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    __resetRpcRuntimeForTests();
  });

  it("resolves the newly selected RPC endpoint on subsequent requests after client creation", async () => {
    const requestedUrls: string[] = [];
    const makeJsonRpcResponse = (body: unknown) => {
      const parsed = typeof body === "string" ? JSON.parse(body) : body;
      const payload = Array.isArray(parsed)
        ? parsed.map((item: { id: number }) => ({ jsonrpc: "2.0", id: item.id, result: "0x1" }))
        : { jsonrpc: "2.0", id: parsed?.id ?? 1, result: "0x1" };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requestedUrls.push(String(input));
      return makeJsonRpcResponse(init?.body ?? { id: 1 });
    }) as typeof fetch;

    const client = createPublicClient({
      chain: mainnet,
      transport: createRpcTransport(mainnet, { fallbackUrls: [], localNode: false }),
    });

    await client.request({ method: "eth_chainId" });
    expect(requestedUrls[0]).toBe(`${RPC_URL}/1`);

    const probeFetcher = (async (input: RequestInfo | URL) =>
      String(input).startsWith("https://primary.example")
        ? new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { message: "primary down" } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        : new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })) as typeof fetch;

    await initializeRpcRuntime({
      candidates: ["https://primary.example", "https://fallback.example"],
      expectedChainId: 1,
      localNode: false,
      fetcher: probeFetcher,
    });

    await client.request({ method: "eth_chainId" });
    expect(requestedUrls[1]).toBe("https://fallback.example/1");

    const wagmiClient = wagmiConfig.getClient({ chainId: mainnet.id });
    await wagmiClient.request({ method: "eth_chainId" });
    expect(requestedUrls[2]).toBe("https://fallback.example/1");
  });
});
