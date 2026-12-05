import { mainnet, anvil, type Chain } from "viem/chains";
import { fallback } from "viem";
import { createConfig, http, injected, type Transport } from "wagmi";
import { createTransport } from "viem";
import { getChainRpcUrl, isLocalNode, RPC_FALLBACK_URLS, RPC_URL } from "../constants/config";
import { getResolvedRpcBaseUrl } from "../utils/rpc-runtime";

export { getChainRpcUrl };

export const supportedChains: readonly [Chain, ...Chain[]] = isLocalNode ? [mainnet, anvil] : [mainnet];

type ChainId = (typeof supportedChains)[number]["id"];
type TransportsMap = Record<ChainId, Transport>;

/** Bound every RPC transport so a stalled endpoint cannot hold a request open. */
const RPC_TRANSPORT_TIMEOUT_MS = 2_000;

/**
 * Returns the base URLs that should back a chain transport: the primary alone in
 * local-node mode (Anvil does not serve chain paths), otherwise the primary followed
 * by the configured public fallbacks with duplicates removed.
 */
export function getRpcTransportUrls(
  chain: Chain,
  {
    fallbackUrls = RPC_FALLBACK_URLS,
    localNode = isLocalNode,
    rpcUrl = RPC_URL,
  }: {
    fallbackUrls?: readonly string[];
    localNode?: boolean;
    rpcUrl?: string;
  } = {}
): string[] {
  const rpcUrls = localNode ? [rpcUrl] : [rpcUrl, ...fallbackUrls];
  return [...new Set(rpcUrls.map((currentRpcUrl) => getChainRpcUrl(currentRpcUrl, chain.id, localNode)))];
}

// Cache of concrete transport instances keyed by chain + selected base URL so that
// batching/retry/timeout behaviour is preserved while the selected URL can change.
const transportInstanceCache = new Map<string, ReturnType<Transport>>();

function getTransportInstance(chain: Chain, selectedRpcUrl: string): ReturnType<Transport> {
  const key = `${chain.id}:${selectedRpcUrl}`;
  let instance = transportInstanceCache.get(key);
  if (!instance) {
    const urls = getRpcTransportUrls(chain, { rpcUrl: selectedRpcUrl });
    const httpTransports = urls.map((url) =>
      http(url, {
        batch: false,
        timeout: RPC_TRANSPORT_TIMEOUT_MS,
      })
    );
    const factory = httpTransports.length === 1 ? httpTransports[0] : fallback(httpTransports, { rank: false });
    instance = factory({ chain });
    transportInstanceCache.set(key, instance);
  }
  return instance;
}

/**
 * Builds a transport whose request handler resolves the runtime-selected RPC base
 * URL on every request, so a client created before the health probe finishes
 * (or before the selection changes) still hits the newly selected endpoint.
 */
export function dynamicRpcTransport(chain: Chain): Transport {
  return ({ chain: c }) => {
    const resolvedChain = (c ?? chain) as Chain;
    const request = async (args: { method: string; params?: unknown[] }) => {
      const selectedRpcUrl = getResolvedRpcBaseUrl() || RPC_URL;
      const instance = getTransportInstance(resolvedChain, selectedRpcUrl);
      return instance.request(args as never);
    };
    return createTransport(
      {
        key: "dynamicRpc",
        name: "Dynamic RPC",
        request: request as never,
        type: "http",
      },
      { url: undefined }
    );
  };
}

// Backwards-compatible alias.
export const createRpcTransport = dynamicRpcTransport;

const transports = supportedChains.reduce<TransportsMap>((acc, chain) => {
  acc[chain.id] = dynamicRpcTransport(chain);
  return acc;
}, {} as TransportsMap);

export const wagmiConfig = createConfig({
  chains: supportedChains,
  transports,
  connectors: [injected()],
  batch: {
    multicall: false, // Disabled because rpc.ubq.fi already uses multicall
  },
});