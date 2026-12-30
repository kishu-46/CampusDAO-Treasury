"use client";

import {
  ArrowDownToLine,
  ExternalLink,
  Landmark,
  Loader2,
  Send,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { parseEther } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { CONTRACT_ADDRESS, STUDENT_CLUB_DAO_ABI, isContractConfigured } from "@/lib/contract";
import { extractErrorMessage, formatEth } from "@/lib/format";
import { getExplorerTxUrl } from "@/lib/wagmi";

interface TreasuryOverviewProps {
  treasuryBalance: bigint;
  memberCount: bigint;
  quorumRequired: bigint;
  activeProposalsCount: number;
  totalFundsDisbursed: bigint;
  onRefresh: () => void;
}

const PRESET_AMOUNTS = ["0.05", "0.1", "0.5", "1.0"];

export function TreasuryOverview({
  treasuryBalance,
  memberCount,
  quorumRequired,
  activeProposalsCount,
  totalFundsDisbursed,
  onRefresh,
}: TreasuryOverviewProps) {
  const { isConnected, chain } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [amountEth, setAmountEth] = useState("0.1");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  const handleDeposit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isConnected) {
      toast.error("Please connect MetaMask first.");
      return;
    }
    if (!isContractConfigured()) {
      toast.error("Contract address is not configured in .env.local.");
      return;
    }

    let valueWei: bigint;
    try {
      valueWei = parseEther(amountEth.trim());
      if (valueWei <= 0n) throw new Error("Amount must be positive");
    } catch {
      toast.error("Enter a valid ETH deposit amount greater than 0.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading("Confirm treasury deposit in MetaMask...");
    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "deposit",
        value: valueWei,
      });

      toast.loading("Waiting for block confirmation...", { id: toastId });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      setLastTxHash(hash);
      toast.success(`Deposited ${amountEth} ETH into CampusDAO Treasury!`, {
        id: toastId,
      });
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  const explorerUrl = lastTxHash ? getExplorerTxUrl(chain?.id, lastTxHash) : null;

  return (
    <section aria-label="Treasury Overview">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Treasury Overview</h2>
          <p className="text-sm text-slate-500">
            Real-time on-chain club vault metrics & sponsor funding
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLastTxHash(null);
            setIsModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
        >
          <ArrowDownToLine className="h-4 w-4" />
          Fund Treasury
        </button>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Treasury Balance
            </span>
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <Landmark className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {formatEth(treasuryBalance)} <span className="text-base font-semibold text-slate-500">ETH</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Available for approved proposals</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Members
            </span>
            <div className="rounded-lg bg-violet-50 p-2 text-violet-600">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {memberCount.toString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            30% quorum requires {quorumRequired.toString()} vote
            {quorumRequired === 1n ? "" : "s"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Proposals
            </span>
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <Vote className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {activeProposalsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Open for member ballots</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Funds Disbursed
            </span>
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <Send className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {formatEth(totalFundsDisbursed)} <span className="text-base font-semibold text-slate-500">ETH</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Cumulative executed payouts</p>
        </div>
      </div>

      {/* Fund Treasury Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Fund Club Treasury</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Anyone (club members, alumni, or sponsors) can deposit ETH directly into the DAO vault.
            </p>

            <form onSubmit={handleDeposit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Amount (ETH)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.0001"
                  value={amountEth}
                  onChange={(e) => setAmountEth(e.target.value)}
                  placeholder="0.1"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  required
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {PRESET_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountEth(preset)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        amountEth === preset
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {preset} ETH
                    </button>
                  ))}
                </div>
              </div>

              {lastTxHash && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-semibold">Deposit confirmed!</p>
                  <p className="mt-1 truncate font-mono text-[11px]">{lastTxHash}</p>
                  {explorerUrl && (
                    <a
                      href={explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 font-semibold text-emerald-700 underline"
                    >
                      View on Sepolia Etherscan <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !isConnected}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isSubmitting ? "Confirming..." : "Deposit ETH"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
