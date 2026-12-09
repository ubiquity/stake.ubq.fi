import { afterEach, describe, expect, it, spyOn } from "bun:test";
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

describe("dynamic RPC transport", () => {
  afterEach(() => {
    __resetRpcRuntimeForTests();
  });

  it("uses the selected fallback for the next request on the same cached client", async () => {
    const requestedUrls: string[] = [];
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      (async (input: RequestInfo | URL, init?: RequestInit) => {
        requestedUrls.push(String(input));
        const body = JSON.parse(String(init?.body)) as { id: number } | { id: number }[];
        const reply = (request: { id: number }) => ({ jsonrpc: "2.0", id: request.id, result: "0x1" });
        return new Response(JSON.stringify(Array.isArray(body) ? body.map(reply) : reply(body)), {
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch
    );

    try {
      const client = wagmiConfig.getClient({ chainId: mainnet.id });
      expect(await client.request({ method: "eth_blockNumber" })).toBe("0x1");

      await initializeRpcRuntime({
        candidates: [RPC_URL, "https://fallback.example"],
        expectedChainId: mainnet.id,
        localNode: false,
        fetcher: (async (input: RequestInfo | URL) =>
          new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              result: String(input) === getChainRpcUrl(RPC_URL, mainnet.id) ? "0x2" : "0x1",
            }),
            { headers: { "content-type": "application/json" } }
          )) as typeof fetch,
      });

      expect(wagmiConfig.getClient({ chainId: mainnet.id })).toBe(client);
      expect(await client.request({ method: "eth_blockNumber" })).toBe("0x1");
      expect(requestedUrls).toEqual([getChainRpcUrl(RPC_URL, mainnet.id), "https://fallback.example/1"]);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("createRpcTransport", () => {
  it("constructs a two-endpoint client and uses the fallback when the primary fails", async () => {
    const primaryUrl = "https://primary.example/1";
    const fallbackUrl = "https://fallback.example/1";
    const requestedUrls: string[] = [];
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === primaryUrl) return new Response("Primary unavailable", { status: 503 });
        if (url !== fallbackUrl) throw new Error(`Unexpected RPC URL: ${url}`);

        const body = JSON.parse(String(init?.body));
        const reply = ({ id }: { id: number }) => ({ jsonrpc: "2.0", id, result: "0x1" });
        return Response.json(Array.isArray(body) ? body.map(reply) : reply(body));
      }) as typeof fetch
    );

    try {
      const client = createPublicClient({
        chain: mainnet,
        transport: (params) => {
          const transport = createRpcTransport(mainnet, {
            rpcUrl: "https://primary.example",
            fallbackUrls: ["https://fallback.example"],
            localNode: false,
          })(params);

          expect(transport.config.type).toBe("fallback");
          return transport;
        },
      });

      expect(await client.request({ method: "eth_chainId" })).toBe("0x1");
      expect(requestedUrls).toEqual([primaryUrl, fallbackUrl]);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
