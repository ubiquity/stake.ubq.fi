import { describe, expect, it } from "bun:test";

import {
  DEFAULT_MAINNET_RPC_FALLBACKS,
  getDefaultRpcUrl,
  getRpcFallbackUrls,
  LOCAL_NODE_RPC_URL,
  MAINNET_RPC_FALLBACK_URL,
  resolveRpcBaseUrl,
  resolveRpcConfig,
} from "../config";

describe("getDefaultRpcUrl", () => {
  it("pins local-node mode to the raw Anvil endpoint", () => {
    expect(getDefaultRpcUrl("local-node", "http://localhost:5173", "localhost")).toBe(LOCAL_NODE_RPC_URL);
  });

  it("uses the public endpoint for dev and Deno Deploy previews", () => {
    expect(getDefaultRpcUrl("dev", "http://localhost:5173", "localhost")).toBe(MAINNET_RPC_FALLBACK_URL);
    expect(getDefaultRpcUrl("prod", "https://preview.deno.dev", "preview.deno.dev")).toBe(MAINNET_RPC_FALLBACK_URL);
  });

  it("keeps the production origin-relative /rpc behavior", () => {
    expect(getDefaultRpcUrl("prod", "https://stake.ubq.fi", "stake.ubq.fi")).toBe("https://stake.ubq.fi/rpc");
    expect(getDefaultRpcUrl("prod", "", "stake.ubq.fi")).toBe("/rpc");
  });
});

describe("getRpcFallbackUrls", () => {
  it("adds the public fallback only when the primary differs", () => {
    expect(getRpcFallbackUrls("https://example.com/rpc", "dev")).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(getRpcFallbackUrls("https://rpc.ubq.fi/", "dev")).toEqual([]);
    expect(getRpcFallbackUrls("http://localhost:8545", "local-node")).toEqual([]);
  });
});

describe("resolveRpcConfig", () => {
  it("pins local-node mode to the raw Anvil endpoint with no fallbacks", () => {
    const warnings: string[] = [];
    const resolved = resolveRpcConfig({
      mode: "local-node",
      hostname: "localhost",
      origin: "http://localhost:5173",
      envRpcUrl: MAINNET_RPC_FALLBACK_URL,
      warn: (message) => warnings.push(message),
    });

    expect(resolved.rpcUrl).toBe(LOCAL_NODE_RPC_URL);
    expect(resolved.fallbackRpcUrls).toEqual([]);
    expect(resolved.source).toBe("default");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("pinned to");
  });

  it("uses a valid env URL and drops the public fallback when it matches", () => {
    const resolved = resolveRpcConfig({
      mode: "dev",
      hostname: "localhost",
      origin: "http://localhost:5173",
      envRpcUrl: "https://example.com/rpc/",
    });

    expect(resolved.rpcUrl).toBe("https://example.com/rpc");
    expect(resolved.fallbackRpcUrls).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(resolved.source).toBe("env");
    expect(resolved.warnings).toEqual([]);

    const publicResolved = resolveRpcConfig({
      mode: "dev",
      hostname: "localhost",
      origin: "http://localhost:5173",
      envRpcUrl: MAINNET_RPC_FALLBACK_URL,
    });
    expect(publicResolved.rpcUrl).toBe(MAINNET_RPC_FALLBACK_URL);
    expect(publicResolved.fallbackRpcUrls).toEqual([]);
  });

  it("warns about explicitly empty overrides and retains mode-specific defaults", () => {
    for (const mode of ["dev", "prod"]) {
      const warnings: string[] = [];
      const resolved = resolveRpcConfig({
        mode,
        hostname: "stake.ubq.fi",
        origin: "https://stake.ubq.fi",
        envRpcUrl: "",
        warn: (message) => warnings.push(message),
      });

      expect(resolved.rpcUrl).toBe(mode === "dev" ? MAINNET_RPC_FALLBACK_URL : "https://stake.ubq.fi/rpc");
      expect(resolved.source).toBe("default");
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain("invalid VITE_RPC_URL");
    }
  });

  it("warns and falls back when VITE_RPC_URL is invalid", () => {
    const warnings: string[] = [];
    const resolved = resolveRpcConfig({
      mode: "dev",
      hostname: "localhost",
      origin: "http://localhost:5173",
      envRpcUrl: "this-is-not-a-url",
      warn: (message) => warnings.push(message),
    });

    expect(resolved.rpcUrl).toBe(MAINNET_RPC_FALLBACK_URL);
    expect(resolved.source).toBe("default");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("invalid VITE_RPC_URL");
  });

  it("warns and keeps the production /rpc fallback when the env URL is protocol-relative", () => {
    const warnings: string[] = [];
    const resolved = resolveRpcConfig({
      mode: "prod",
      hostname: "stake.ubq.fi",
      origin: "https://stake.ubq.fi",
      envRpcUrl: "//evil.example/rpc",
      warn: (message) => warnings.push(message),
    });

    expect(resolved.rpcUrl).toBe("https://stake.ubq.fi/rpc");
    expect(resolved.fallbackRpcUrls).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(warnings[0]).toContain("Protocol-relative");
  });

  it("uses the production origin-relative /rpc default", () => {
    const resolved = resolveRpcConfig({ mode: "prod", hostname: "stake.ubq.fi", origin: "https://stake.ubq.fi" });

    expect(resolved.rpcUrl).toBe("https://stake.ubq.fi/rpc");
    expect(resolved.fallbackRpcUrls).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(resolved.source).toBe("default");
    expect(resolved.warnings).toEqual([]);
    expect(DEFAULT_MAINNET_RPC_FALLBACKS).toContain(MAINNET_RPC_FALLBACK_URL);
  });
});

describe("resolveRpcBaseUrl", () => {
  it("exposes the base URL, fallbacks and resolution source", () => {
    const fromEnv = resolveRpcBaseUrl({
      mode: "dev",
      hostname: "localhost",
      origin: "http://localhost:5173",
      envRpcUrl: "https://example.com/rpc",
    });

    expect(fromEnv.rpcBaseUrl).toBe("https://example.com/rpc");
    expect(fromEnv.fallbacks).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(fromEnv.source).toBe("env");
    expect(fromEnv.warnings).toEqual([]);

    const fromDefault = resolveRpcBaseUrl({ mode: "prod", hostname: "stake.ubq.fi", origin: "https://stake.ubq.fi" });
    expect(fromDefault.rpcBaseUrl).toBe("https://stake.ubq.fi/rpc");
    expect(fromDefault.fallbacks).toEqual([MAINNET_RPC_FALLBACK_URL]);
    expect(fromDefault.source).toBe("default");
  });
});
