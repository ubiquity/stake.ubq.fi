import { useRef } from "react";
import { type Address, parseUnits } from "viem";
import { useReadContract, useWriteContract, usePublicClient } from "wagmi";
import { waitForTransactionReceipt } from "viem/actions";
import { stakingContract } from "../constants/contracts";
import erc20Abi from "../abis/erc20";
import { toValidAddress } from "../utils";
import { useToast } from "../ui/toast";
import { runTransaction } from "../utils/transaction-feedback";

interface UseStakingParams {
  poolId: bigint;
  userAddress: string | undefined;
  lpToken:
    | {
        address: Address;
        name: string;
        symbol: string;
        decimals: number;
      }
    | undefined;
  isConnected: boolean;
  onTransactionComplete: () => void | Promise<unknown>;
}

export const useStaking = ({ poolId, userAddress, lpToken, isConnected, onTransactionComplete }: UseStakingParams) => {
  const validUserAddress = toValidAddress(userAddress);
  const publicClient = usePublicClient();
  const { toast } = useToast();
  const inFlight = useRef(false);
  const { writeContractAsync } = useWriteContract();

  const userInfo = useReadContract({
    ...stakingContract,
    functionName: "getStakingUserInfo",
    args: [poolId, validUserAddress],
    query: { enabled: isConnected && !!userAddress },
  });

  const pendingRewards = useReadContract({
    ...stakingContract,
    functionName: "getPendingStakingRewards",
    args: [poolId, validUserAddress],
    query: { enabled: isConnected && !!userAddress },
  });

  const allowance = useReadContract({
    abi: erc20Abi,
    address: lpToken?.address,
    functionName: "allowance",
    args: [validUserAddress, stakingContract.address],
    query: { enabled: isConnected && !!userAddress && !!lpToken?.address },
  });

  const balance = useReadContract({
    abi: erc20Abi,
    address: lpToken?.address,
    functionName: "balanceOf",
    args: [validUserAddress],
    query: { enabled: isConnected && !!userAddress && !!lpToken?.address },
  });

  const execute = (label: string, successMessage: string, submit: () => Promise<`0x${string}`>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    void runTransaction({
      toast,
      label,
      successMessage,
      submit: () => {
        if (!isConnected || !userAddress) throw new Error("Connect your wallet and try again.");
        if (!publicClient) throw new Error("No RPC connection available. Check your connection and try again.");
        return submit();
      },
      waitForReceipt: (hash) => waitForTransactionReceipt(publicClient!, { hash }),
      onComplete: () => {
        inFlight.current = false;
        return onTransactionComplete();
      },
    });
  };

  const parseAmount = (amount: string) => {
    if (!lpToken) throw new Error("LP token information unavailable. Refresh and try again.");
    const parsed = parseUnits(amount, lpToken.decimals);
    if (parsed <= 0n) throw new Error("Enter a positive amount and try again.");
    return parsed;
  };

  const executeStake = (amount: string) =>
    execute("Stake", "Staked and claimed rewards successfully", () =>
      writeContractAsync({ ...stakingContract, functionName: "stake", args: [poolId, parseAmount(amount)] })
    );

  const executeUnstake = (amount: string) =>
    execute("Unstake", "Unstaked and claimed rewards successfully", () =>
      writeContractAsync({ ...stakingContract, functionName: "unstake", args: [poolId, parseAmount(amount)] })
    );

  const executeClaim = () =>
    execute("Reward claim", "Claimed rewards successfully", () => writeContractAsync({ ...stakingContract, functionName: "unstake", args: [poolId, 0n] }));

  const executeApprove = (amount: string) =>
    execute("Approval", "Approved successfully", () => {
      const value = parseAmount(amount);
      return writeContractAsync({ abi: erc20Abi, address: lpToken!.address, functionName: "approve", args: [stakingContract.address, value] });
    });

  const refetchAll = () =>
    Promise.all(isConnected && userAddress ? [userInfo.refetch(), pendingRewards.refetch(), ...(lpToken ? [allowance.refetch(), balance.refetch()] : [])] : []);

  return {
    data: { userInfo, pendingRewards, allowance, balance },
    actions: { executeStake, executeUnstake, executeClaim, executeApprove },
    refetchAll,
  };
};
