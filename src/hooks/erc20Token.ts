import { erc20Abi } from "viem";
import { useReadContracts } from "wagmi";

export function useErc20Token(tokenAddress: `0x${string}` | undefined) {
  const tokenInfo = useReadContracts({
    allowFailure: false,
    contracts: [
      {
        abi: erc20Abi,
        address: tokenAddress,
        functionName: "name",
      },
      {
        abi: erc20Abi,
        address: tokenAddress,
        functionName: "symbol",
      },
      {
        abi: erc20Abi,
        address: tokenAddress,
        functionName: "decimals",
      },
    ],
    query: {
      enabled: !!tokenAddress,
    },
  });

  return {
    ...tokenInfo,
    data:
      !tokenAddress || !tokenInfo.data
        ? undefined
        : {
            address: tokenAddress,
            name: tokenInfo.data[0],
            symbol: tokenInfo.data[1],
            decimals: tokenInfo.data[2],
          },
  };
}
