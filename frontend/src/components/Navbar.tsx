"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  GraduationCap,
  ShieldCheck,
  UserCheck,
  UserX,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAccount, useSwitchChain } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { shortenAddress } from "@/lib/format";
import { DEFAULT_CHAIN_ID } from "@/lib/wagmi";

interface NavbarProps {
  isOwner: boolean;
  isMember: boolean;
}

export function Navbar({ isOwner, isMember }: NavbarProps) {
  const { address, isConnected, chain } = useAccount();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const [hasMetaMask, setHasMetaMask] = useState<boolean>(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const eth = (window as unknown as { ethereum?: { isMetaMask?: boolean; providers?: Array<{ isMetaMask?: boolean }> } }).ethereum;
    const detected = Boolean(
      eth && (eth.isMetaMask || eth.providers?.some((p) => p.isMetaMask))
    );
    setHasMetaMask(detected);
  }, []);

  const isSepolia = chain?.id === sepolia.id;
  const isLocalhost = chain?.id === hardhat.id;
  const isWrongChain = isConnected && chain?.id !== DEFAULT_CHAIN_ID;

  const handleCopy = async () => {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    toast.success("Wallet address copied");
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                CampusDAO Treasury
              </h1>
              <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:inline-block">
                1-Member-1-Vote
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Transparent On-Chain Student Club Governance
            </p>
          </div>
        </div>

        {/* Status Badges & MetaMask Connect */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!hasMetaMask && (
            <a
              href="https://metamask.io/download/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <Download className="h-3.5 w-3.5" />
              Install MetaMask
            </a>
          )}

          {isConnected && (
            <>
              {/* Network Status Badge */}
              {isWrongChain ? (
                <button
                  type="button"
                  onClick={() => switchChain({ chainId: DEFAULT_CHAIN_ID })}
                  disabled={isSwitching}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {isSwitching ? "Switching..." : `Wrong Network — Switch to ${DEFAULT_CHAIN_ID === hardhat.id ? "Localhost" : "Sepolia"}`}
                </button>
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    isSepolia
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-indigo-200 bg-indigo-50 text-indigo-700"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSepolia ? "bg-emerald-500" : "bg-indigo-500"
                    }`}
                  />
                  {isSepolia ? "Sepolia Testnet" : "Localhost 31337"}
                </span>
              )}

              {/* Role Badge */}
              {isOwner ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </span>
              ) : isMember ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <UserCheck className="h-3.5 w-3.5" />
                  Verified Member
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  <UserX className="h-3.5 w-3.5" />
                  Guest
                </span>
              )}

              {/* Address Copy Pill */}
              {address && (
                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy wallet address"
                  className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700 transition hover:bg-slate-100 md:inline-flex"
                >
                  {shortenAddress(address)}
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
              )}
            </>
          )}

          {/* RainbowKit MetaMask Connect Button */}
          <ConnectButton.Custom>
            {({
              account,
              chain: rkChain,
              openAccountModal,
              openChainModal,
              openConnectModal,
              mounted,
            }) => {
              const ready = mounted;
              const connected = ready && account && rkChain;

              if (!ready) {
                return (
                  <div className="h-9 w-36 animate-pulse rounded-xl bg-slate-200" />
                );
              }

              if (!connected) {
                return (
                  <button
                    type="button"
                    onClick={openConnectModal}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                  >
                    <Wallet className="h-4 w-4" />
                    Connect MetaMask
                  </button>
                );
              }

              if (rkChain.unsupported) {
                return (
                  <button
                    type="button"
                    onClick={openChainModal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Switch Network
                  </button>
                );
              }

              return (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={openChainModal}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
                  >
                    {rkChain.name}
                  </button>
                  <button
                    type="button"
                    onClick={openAccountModal}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
                  >
                    <Wallet className="h-3.5 w-3.5 text-indigo-300" />
                    {account.displayName}
                  </button>
                </div>
              );
            }}
          </ConnectButton.Custom>
        </div>
      </div>

      {/* Prominent Wrong-Network Banner */}
      {isWrongChain && (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2.5 text-center text-xs text-rose-900">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-3">
            <span className="font-medium">
              Connected to {chain?.name || `Chain ID ${chain?.id}`}. This app is configured for {DEFAULT_CHAIN_ID === hardhat.id ? "Localhost 31337" : "Sepolia Testnet"}; switch networks to use its DAO contract.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => switchChain({ chainId: DEFAULT_CHAIN_ID })}
                disabled={isSwitching}
                className="rounded-md bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Switch to {DEFAULT_CHAIN_ID === hardhat.id ? "Localhost" : "Sepolia"}
              </button>
              <button
                type="button"
                onClick={() => switchChain({ chainId: hardhat.id })}
                disabled={isSwitching}
                className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
              >
                Switch to Localhost
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
