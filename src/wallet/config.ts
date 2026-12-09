import { mainnet, anvil, type Chain } from "viem/chains";
import { fallback } from "viem";
import { createConfig, http, injected, type Transport } from "wagmi";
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

export function createRpcTransport(chain: Chain, options: Parameters<typeof getRpcTransportUrls>[1] = {}): Transport {
  const selectedRpcUrl = getResolvedRpcBaseUrl() || RPC_URL;
  const transportFactories: Transport[] = getRpcTransportUrls(chain, { rpcUrl: selectedRpcUrl, ...options }).map((rpcUrl) =>
    http(rpcUrl, {
      batch: !(options.localNode ?? isLocalNode),
      timeout: RPC_TRANSPORT_TIMEOUT_MS,
    })
  );

  if (transportFactories.length === 1) return transportFactories[0];
  // viem initializes each factory with the client's parameters when building the fallback.
  return fallback(transportFactories, { rank: false });
}

// Wagmi memoizes clients, so resolve endpoint changes at request time.
function dynamicRpcTransport(chain: Chain): Transport {
  return (options) => {
    let rpcUrl = getResolvedRpcBaseUrl() || RPC_URL;
    let transport = createRpcTransport(chain, { rpcUrl })(options);

    return {
      ...transport,
      request: (...args) => {
        const selectedRpcUrl = getResolvedRpcBaseUrl() || RPC_URL;
        if (selectedRpcUrl !== rpcUrl) {
          transport = createRpcTransport(chain, { rpcUrl: selectedRpcUrl })(options);
          rpcUrl = selectedRpcUrl;
        }
        return transport.request(...args);
      },
    };
  };
}

// Anvil doesn't support URLs like http://localhost:8545/31337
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
