import { describe, expect, it } from "bun:test";

import { getChainRpcUrl, isDenoDeployHost, isValidRpcUrl, validateRpcUrl } from "../config";

describe("isDenoDeployHost", () => {
  it("matches Deno Deploy preview hostnames", () => {
    expect(isDenoDeployHost("stake-ubq-fi.deno.dev")).toBe(true);
    expect(isDenoDeployHost("p-stake-ubq-fi.ubiquity-dao.deno.net")).toBe(true);
  });

  it("does not match unrelated hostnames", () => {
    expect(isDenoDeployHost("stake.ubq.fi")).toBe(false);
    expect(isDenoDeployHost("localhost")).toBe(false);
  });
});

describe("validateRpcUrl", () => {
  it("accepts absolute http(s) URLs and relative paths", () => {
    expect(validateRpcUrl("https://rpc.ubq.fi").valid).toBe(true);
    expect(validateRpcUrl("http://localhost:8545").valid).toBe(true);
    expect(validateRpcUrl("/rpc").valid).toBe(true);
  });

  it("rejects protocol-relative URLs", () => {
    const result = validateRpcUrl("//rpc.ubq.fi");
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("Protocol-relative");
  });

  it("reports typed reasons for unsupported and malformed values", () => {
    expect(validateRpcUrl("ftp://rpc.ubq.fi").reason).toContain("http");
    expect(validateRpcUrl("not a url").reason).toContain("absolute");
    expect(validateRpcUrl("   ").reason).toContain("empty");
  });

  it("rejects URLs that browsers repair or resolve to a different origin", () => {
    for (const value of ["https:rpc.example", "https:/rpc.example", "https:///rpc.example", "/\\rpc.example", "/rpc\n/1", "https://user@rpc.example"]) {
      expect(validateRpcUrl(value).valid).toBe(false);
    }
  });

  it("mirrors validation through isValidRpcUrl", () => {
    expect(isValidRpcUrl("https://rpc.ubq.fi")).toBe(true);
    expect(isValidRpcUrl("/rpc")).toBe(true);
    expect(isValidRpcUrl("//rpc.ubq.fi")).toBe(false);
    expect(isValidRpcUrl("")).toBe(false);
  });
});

describe("getChainRpcUrl", () => {
  it("appends the chain id outside local-node mode", () => {
    expect(getChainRpcUrl("https://rpc.ubq.fi", 1, false)).toBe("https://rpc.ubq.fi/1");
    expect(getChainRpcUrl("https://rpc.ubq.fi/", 1, false)).toBe("https://rpc.ubq.fi/1");
  });

  it("appends the chain to a root-relative base without creating a protocol-relative URL", () => {
    expect(getChainRpcUrl("/", 1, false)).toBe("/1");
    expect(getChainRpcUrl("/?key=abc", 1, false)).toBe("/1?key=abc");
  });

  it("keeps local-node URLs raw and unsuffixed", () => {
    expect(getChainRpcUrl("http://localhost:8545", 31337, true)).toBe("http://localhost:8545");
    expect(getChainRpcUrl("http://localhost:8545/", 31337, true)).toBe("http://localhost:8545");
  });

  it("keeps query strings after the chain path", () => {
    expect(getChainRpcUrl("https://rpc.example/rpc?key=abc", 1, false)).toBe("https://rpc.example/rpc/1?key=abc");
    expect(getChainRpcUrl("https://rpc.example/rpc/?key=abc", 1, false)).toBe("https://rpc.example/rpc/1?key=abc");
  });
});
