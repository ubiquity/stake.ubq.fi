import { describe, expect, it } from "bun:test";

import { DEFAULT_RPC_HEALTH_TIMEOUT_MS, rpcHealthCheck } from "../src/utils/rpc-health";

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetcherReturning = (body: unknown, status = 200): typeof fetch => (async () => jsonResponse(body, status)) as typeof fetch;

const hangingFetcher = ((_input: RequestInfo | URL, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  })) as typeof fetch;

describe("rpcHealthCheck", () => {
  it("returns a healthy result with the parsed chain id and latency", async () => {
    const result = await rpcHealthCheck("https://rpc.example", {
      expectedChainId: 1,
      fetcher: fetcherReturning({ jsonrpc: "2.0", id: 1, result: "0x1" }),
    });

    expect(result.status).toBe("healthy");
    expect(result.chainId).toBe(1);
    expect(result.chainIdHex).toBe("0x1");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("rejects malformed and unsafe chain IDs instead of partially parsing them", async () => {
    for (const chainId of ["0x1garbage", "0x-1", "0x", "0x20000000000001", 1, null]) {
      const result = await rpcHealthCheck("https://rpc.example", { fetcher: fetcherReturning({ result: chainId }) });

      expect(result.status).toBe("rpc-error");
      expect(result.chainId).toBeUndefined();
    }
  });

  it("reports malformed JSON and non-object payloads as RPC errors", async () => {
    const malformedFetcher = (async () => new Response("not JSON")) as typeof fetch;
    const malformed = await rpcHealthCheck("https://rpc.example", { fetcher: malformedFetcher });
    expect(malformed.status).toBe("rpc-error");

    for (const payload of [null, [], "invalid", { error: { message: 42 } }]) {
      const result = await rpcHealthCheck("https://rpc.example", { fetcher: fetcherReturning(payload) });
      expect(result.status).toBe("rpc-error");
      expect(typeof result.error).toBe("string");
    }
  });

  it("sends an eth_chainId POST to origin-relative production endpoints", async () => {
    let request: RequestInit | undefined;
    let url: RequestInfo | URL | undefined;
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      url = input;
      request = init;
      return jsonResponse({ result: "0x1" });
    }) as typeof fetch;

    const result = await rpcHealthCheck("/rpc/1", { expectedChainId: 1, fetcher });

    expect(result.status).toBe("healthy");
    expect(url).toBe("/rpc/1");
    expect(request?.method).toBe("POST");
    expect(JSON.parse(request?.body as string)).toEqual({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] });
  });

  it("detects an expectedChainId mismatch", async () => {
    const result = await rpcHealthCheck("https://rpc.example", {
      expectedChainId: 31337,
      fetcher: fetcherReturning({ jsonrpc: "2.0", id: 1, result: "0x1" }),
    });

    expect(result.status).toBe("mismatched-chain");
    expect(result.chainId).toBe(1);
    expect(result.error).toContain("Expected chain 31337");
  });

  it("reports HTTP failures as unreachable", async () => {
    const result = await rpcHealthCheck("https://rpc.example", { fetcher: fetcherReturning("nope", 502) });

    expect(result.status).toBe("unreachable");
    expect(result.error).toBe("HTTP 502");
  });

  it("reports JSON-RPC error payloads", async () => {
    const result = await rpcHealthCheck("https://rpc.example", {
      fetcher: fetcherReturning({ jsonrpc: "2.0", id: 1, error: { message: "upstream failed" } }),
    });

    expect(result.status).toBe("rpc-error");
    expect(result.error).toBe("upstream failed");
  });

  it("rejects invalid and protocol-relative URLs before fetching", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls += 1;
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: "0x1" });
    }) as typeof fetch;

    const invalid = await rpcHealthCheck("//rpc.example", { fetcher });

    expect(invalid.status).toBe("invalid-url");
    expect(calls).toBe(0);
  });

  it("times out hanging probes", async () => {
    const result = await rpcHealthCheck("https://rpc.example", { timeoutMs: 5, fetcher: hangingFetcher });

    expect(result.status).toBe("timeout");
    expect(result.error).toContain("Timed out");
  });

  it("times out even when the fetcher ignores abort", async () => {
    const fetcher = (() => new Promise<Response>(() => {})) as typeof fetch;
    const result = await rpcHealthCheck("https://rpc.example", { timeoutMs: 5, fetcher });

    expect(result.status).toBe("timeout");
    expect(result.error).toBe("Timed out after 5ms");
  });

  it("times out a headers-only response with a never-ending body", async () => {
    const response = new Response(new ReadableStream<Uint8Array>());
    const fetcher = (async () => response) as typeof fetch;
    const result = await rpcHealthCheck("https://rpc.example", { timeoutMs: 5, fetcher });

    expect(response.bodyUsed).toBe(true);
    expect(result.status).toBe("timeout");
    expect(result.error).toBe("Timed out after 5ms");
  });

  it(
    "bounds probes even when the fetcher ignores abort",
    async () => {
      let probeSignal: AbortSignal | null | undefined;
      const fetcher = ((_input: RequestInfo | URL, init?: RequestInit) => {
        probeSignal = init?.signal;
        return new Promise<Response>(() => {});
      }) as typeof fetch;

      const result = await rpcHealthCheck("https://rpc.example", { timeoutMs: 5, fetcher });

      expect(result.status).toBe("timeout");
      expect(probeSignal?.aborted).toBe(true);
    },
    250
  );

  it(
    "bounds reading a response body that never completes",
    async () => {
      const fetcher = (async () => {
        const response = jsonResponse({ result: "0x1" });
        response.json = () => new Promise<unknown>(() => {});
        return response;
      }) as typeof fetch;

      const result = await rpcHealthCheck("https://rpc.example", { timeoutMs: 5, fetcher });

      expect(result.status).toBe("timeout");
    },
    250
  );

  it(
    "honors caller cancellation even when the fetcher ignores abort",
    async () => {
      const controller = new AbortController();
      const fetcher = (() => new Promise<Response>(() => {})) as typeof fetch;
      const pending = rpcHealthCheck("https://rpc.example", { fetcher, signal: controller.signal });

      controller.abort();

      expect((await pending).status).toBe("aborted");
    },
    250
  );

  it("honors an already-aborted caller signal without fetching", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls += 1;
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: "0x1" });
    }) as typeof fetch;
    const controller = new AbortController();
    controller.abort();

    const result = await rpcHealthCheck("https://rpc.example", { fetcher, signal: controller.signal });

    expect(result.status).toBe("aborted");
    expect(calls).toBe(0);
  });

  it("aborts an in-flight probe when the caller signal aborts", async () => {
    const controller = new AbortController();
    const pending = rpcHealthCheck("https://rpc.example", { fetcher: hangingFetcher, signal: controller.signal, timeoutMs: 5_000 });

    controller.abort();
    const result = await pending;

    expect(result.status).toBe("aborted");
  });

  it("exposes a short bounded default timeout", () => {
    expect(DEFAULT_RPC_HEALTH_TIMEOUT_MS).toBeLessThanOrEqual(2_000);
  });
});
