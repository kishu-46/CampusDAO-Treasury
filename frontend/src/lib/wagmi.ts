import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";

const projectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "demo-campusdao-project-id";

const sepoliaRpc =
  process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://rpc.sepolia.org";
const localRpc =
  process.env.NEXT_PUBLIC_LOCAL_RPC_URL || "http://127.0.0.1:8545";

const defaultIsLocal = process.env.NEXT_PUBLIC_DEFAULT_CHAIN === "localhost";

export const SUPPORTED_CHAINS = defaultIsLocal
  ? ([hardhat, sepolia] as const)
  : ([sepolia, hardhat] as const);

export const DEFAULT_CHAIN_ID = defaultIsLocal ? hardhat.id : sepolia.id;

const connectors = connectorsForWallets(
  [
    {
      groupName: "Recommended for Students",
      wallets: [metaMaskWallet, injectedWallet],
    },
    {
      groupName: "Other Wallets",
      wallets: [coinbaseWallet, walletConnectWallet],
    },
  ],
  {
    appName: "CampusDAO Treasury",
    projectId,
  }
);

export const wagmiConfig = createConfig({
  connectors,
  chains: SUPPORTED_CHAINS,
  transports: {
    [sepolia.id]: http(sepoliaRpc),
    [hardhat.id]: http(localRpc),
  },
  ssr: true,
});

export function getExplorerTxUrl(chainId: number | undefined, hash: string): string | null {
  if (chainId === sepolia.id) {
    return `https://sepolia.etherscan.io/tx/${hash}`;
  }
  return null;
}

export function getExplorerAddressUrl(chainId: number | undefined, address: string): string | null {
  if (chainId === sepolia.id) {
    return `https://sepolia.etherscan.io/address/${address}`;
  }
  return null;
}
