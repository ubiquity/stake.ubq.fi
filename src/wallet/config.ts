import { mainnet, anvil, type Chain } from "viem/chains";
import { fallback, type EIP1193RequestFn, type TransportConfig } from "viem";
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

function createRpcTransport(rpcUrl: string): Transport {
  return http(rpcUrl, {
    batch: !isLocalNode,
    timeout: RPC_TRANSPORT_TIMEOUT_MS,
  });
}

/**
 * Wraps a transport factory so the URL chain is rebuilt when the resolved endpoint changes
 * instead of when this module is evaluated or when wagmi first builds the client.
 * `src/wallet/config.ts` is statically imported through App -> dashboard-page -> connect-wallet,
 * so it loads before `main.tsx` starts the RPC health probe, and wagmi memoizes the client it
 * builds from these transports. Resolving inside the request handler (with the built transport
 * cached per resolved base URL so batching keeps working) is what lets the probe selection
 * actually replace the endpoint that is called. viem's `fallback` receives unevaluated transport
 * factories, matching the contract of its locked viem 2.x implementation.
 */
export function dynamicRpcTransport(createTransport: () => Transport[]): Transport {
  return (params) => {
    let built: ReturnType<Transport> | null = null;
    let builtKey: string | null = null;

    const ensureBuilt = () => {
      const key = `${getResolvedRpcBaseUrl() || RPC_URL}|${params.chain?.id ?? "any"}`;
      if (!built || builtKey !== key) {
        const transports = createTransport();
        const [primary, ...rest] = transports;
        if (!primary) throw new Error("No RPC transport URL is available");
        built = rest.length === 0 ? primary(params) : fallback(transports, { rank: false })(params);
        builtKey = key;
      }
      return built;
    };

    const request = (async (args: Parameters<EIP1193RequestFn>[0]) => ensureBuilt().request(args)) as EIP1193RequestFn;

    const config: TransportConfig = {
      key: "ubiquityDynamicRpc",
      name: "Ubiquity Dynamic RPC",
      type: "custom",
      request,
      retryCount: params.retryCount ?? 3,
      retryDelay: 150,
      timeout: params.timeout ?? RPC_TRANSPORT_TIMEOUT_MS,
    };

    return { config, request };
  };
}

// Anvil doesn't support URLs like http://localhost:8545/31337
const transports = supportedChains.reduce<TransportsMap>((acc, chain) => {
  acc[chain.id] = dynamicRpcTransport(() =>
    getRpcTransportUrls(chain, { rpcUrl: getResolvedRpcBaseUrl() || RPC_URL }).map((rpcUrl) => createRpcTransport(rpcUrl))
  );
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
