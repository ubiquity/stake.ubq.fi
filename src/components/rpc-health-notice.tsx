import { useEffect } from "react";
import { getChainRpcUrl, isLocalNode, LOCAL_NODE_CHAIN_ID, LOCAL_NODE_RPC_URL } from "../constants/config";
import { useToast } from "../ui/toast";
import { DEFAULT_RPC_HEALTH_TIMEOUT_MS, rpcHealthCheck } from "../utils/rpc-health";
import { getResolvedRpcBaseUrl } from "../utils/rpc-runtime";

export const LOCAL_NODE_UNAVAILABLE_MESSAGE = `Local node RPC unavailable at ${LOCAL_NODE_RPC_URL}. Start Anvil and refresh.`;

const LOCAL_NODE_POLL_INTERVAL_MS = 15_000;
const LOCAL_NODE_TOAST_ID = "local-node-unavailable";

/** Keep critical local-node failures visible until the node recovers. */
export function RpcHealthNotice() {
  const { toast, dismiss } = useToast();

  useEffect(() => {
    if (!isLocalNode) return;

    let cancelled = false;
    const healthUrl = getChainRpcUrl(getResolvedRpcBaseUrl(), LOCAL_NODE_CHAIN_ID, true);
    const unavailable = () => toast({ id: LOCAL_NODE_TOAST_ID, variant: "error", message: LOCAL_NODE_UNAVAILABLE_MESSAGE, duration: null });

    const check = async () => {
      try {
        const result = await rpcHealthCheck(healthUrl, {
          expectedChainId: LOCAL_NODE_CHAIN_ID,
          timeoutMs: DEFAULT_RPC_HEALTH_TIMEOUT_MS,
        });
        if (cancelled) return;
        if (result.status === "healthy") dismiss(LOCAL_NODE_TOAST_ID);
        else unavailable();
      } catch {
        if (!cancelled) unavailable();
      }
    };

    void check();
    const id = setInterval(() => void check(), LOCAL_NODE_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      dismiss(LOCAL_NODE_TOAST_ID);
    };
  }, [toast, dismiss]);

  return null;
}
