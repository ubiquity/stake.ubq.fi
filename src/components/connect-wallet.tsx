import { useEffect } from "react";
import { useAccount, useChainId, useConnect, useDisconnect } from "wagmi";
import { supportedChains } from "../wallet/config";
import { ICONS } from "./iconography";
import { formatWalletAddress, getChainName } from "../utils";
import { useToast } from "../ui/toast";
import { getErrorMessage } from "../utils/transaction-feedback";
import { Button } from "./button";

const WALLET_ERROR_TOAST_ID = "wallet-error";

export function ConnectWalletButton() {
  const { address, isConnected, status } = useAccount();
  const chainId = useChainId();
  const { connect, connectors, status: connectStatus } = useConnect();
  const { toast, dismiss } = useToast();
  const { disconnectAsync } = useDisconnect();

  useEffect(() => {
    dismiss(WALLET_ERROR_TOAST_ID);
  }, [isConnected, chainId, dismiss]);

  const disconnectWallet = async () => {
    try {
      await disconnectAsync();
      dismiss(WALLET_ERROR_TOAST_ID);
    } catch (error) {
      toast({ id: WALLET_ERROR_TOAST_ID, variant: "error", message: `Unable to disconnect: ${getErrorMessage(error)}` });
    }
  };

  const connectWallet = () => {
    const connector = connectors.find((item) => item.id === "injected") ?? connectors[0];

    if (!connector) {
      toast({ id: WALLET_ERROR_TOAST_ID, variant: "error", message: "No injected wallet detected. Install or unlock your wallet and try again." });
      return;
    }

    dismiss(WALLET_ERROR_TOAST_ID);
    connect(
      { connector },
      {
        onError: (error) => {
          toast({ id: WALLET_ERROR_TOAST_ID, variant: "error", message: `Unable to connect: ${getErrorMessage(error)}` });
        },
      }
    );
  };

  const isConnecting = status === "connecting" || connectStatus === "pending";

  if (isConnected && address) {
    return (
      <div className="wallet-connect-container">
        <Button onClick={disconnectWallet} className="wallet-button wallet-button--connected" id="disconnect" title="Click to disconnect wallet">
          {ICONS.DISCONNECT}
          <span>
            {formatWalletAddress(address)} (
            {getChainName(
              chainId,
              supportedChains.map((c) => ({ id: c.id, name: c.name }))
            )}
            )
          </span>
        </Button>
      </div>
    );
  }

  return (
    <Button
      onClick={connectWallet}
      className="wallet-button"
      disabled={isConnecting}
      isLoading={isConnecting}
      isLoadingText="Connecting..."
      title={isConnecting ? "Connecting to wallet..." : "Connect your wallet"}
    >
      {ICONS.CONNECT}
      <span>Connect Wallet</span>
    </Button>
  );
}
