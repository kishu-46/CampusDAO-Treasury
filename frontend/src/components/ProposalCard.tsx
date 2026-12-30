"use client";

import {
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MinusCircle,
  Rocket,
  ThumbsDown,
  ThumbsUp,
  User,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import {
  CONTRACT_ADDRESS,
  STUDENT_CLUB_DAO_ABI,
  type OnChainProposal,
} from "@/lib/contract";
import {
  extractErrorMessage,
  formatCountdown,
  formatEth,
  parseProposalDescription,
  shortenAddress,
} from "@/lib/format";
import { getExplorerAddressUrl, getExplorerTxUrl } from "@/lib/wagmi";

export type ComputedProposalStatus =
  | "active"
  | "ready"
  | "executed"
  | "defeated"
  | "canceled";

export function computeProposalStatus(
  proposal: OnChainProposal,
  memberCount: bigint,
  nowSec: number
): ComputedProposalStatus {
  if (proposal.canceled) return "canceled";
  if (proposal.executed) return "executed";
  if (BigInt(nowSec) < proposal.deadline) return "active";

  const totalVotes =
    proposal.votesFor + proposal.votesAgainst + proposal.votesAbstain;
  const quorumMet = totalVotes * 100n >= memberCount * 30n;
  if (quorumMet && proposal.votesFor > proposal.votesAgainst) {
    return "ready";
  }
  return "defeated";
}

interface ProposalCardProps {
  proposal: OnChainProposal;
  memberCount: bigint;
  quorumRequired: bigint;
  nowSec: number;
  isMember: boolean;
  isOwner: boolean;
  onRefresh: () => void;
}

const STATUS_STYLES: Record<
  ComputedProposalStatus,
  { label: string; className: string }
> = {
  active: {
    label: "Active Voting",
    className: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  ready: {
    label: "Ready to Execute",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  executed: {
    label: "Executed",
    className: "border-teal-200 bg-teal-50 text-teal-800",
  },
  defeated: {
    label: "Defeated",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
  canceled: {
    label: "Canceled",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
};

const VOTE_LABELS: Record<number, string> = {
  0: "Against",
  1: "For",
  2: "Abstain",
};

export function ProposalCard({
  proposal,
  memberCount,
  quorumRequired,
  nowSec,
  isMember,
  isOwner,
  onRefresh,
}: ProposalCardProps) {
  const { address, isConnected, chain } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [execTxHash, setExecTxHash] = useState<string | null>(null);

  const { data: userHasVoted, refetch: refetchHasVoted } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: STUDENT_CLUB_DAO_ABI,
    functionName: "hasVoted",
    args: address ? [proposal.id, address] : undefined,
    query: { enabled: Boolean(address) },
  });

  const { data: userVoteChoice, refetch: refetchVoteChoice } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: STUDENT_CLUB_DAO_ABI,
    functionName: "voteChoice",
    args: address ? [proposal.id, address] : undefined,
    query: { enabled: Boolean(address && userHasVoted) },
  });

  const status = computeProposalStatus(proposal, memberCount, nowSec);
  const statusBadge = STATUS_STYLES[status];
  const { category, body } = parseProposalDescription(proposal.description);

  const totalVotes =
    proposal.votesFor + proposal.votesAgainst + proposal.votesAbstain;
  const totalVotesNum = Number(totalVotes);
  const forPct = totalVotesNum > 0 ? (Number(proposal.votesFor) / totalVotesNum) * 100 : 0;
  const againstPct =
    totalVotesNum > 0 ? (Number(proposal.votesAgainst) / totalVotesNum) * 100 : 0;
  const abstainPct =
    totalVotesNum > 0 ? (Number(proposal.votesAbstain) / totalVotesNum) * 100 : 0;

  const quorumNum = Number(quorumRequired);
  const quorumProgressPct =
    quorumNum > 0 ? Math.min(100, Math.round((totalVotesNum / quorumNum) * 100)) : 100;
  const quorumReached = totalVotes * 100n >= memberCount * 30n;

  const canCancel =
    status === "active" &&
    address &&
    (isOwner || address.toLowerCase() === proposal.proposer.toLowerCase());

  const handleVote = async (support: 0 | 1 | 2) => {
    if (!isConnected || !isMember) {
      toast.error("Only verified club members can vote.");
      return;
    }

    setPendingAction(`vote-${support}`);
    const label = VOTE_LABELS[support];
    const toastId = toast.loading(`Confirm "${label}" vote in MetaMask...`);

    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "vote",
        args: [proposal.id, support],
      });

      toast.loading("Confirming ballot on-chain...", { id: toastId });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      toast.success(`Vote recorded: ${label}`, { id: toastId });
      await Promise.all([refetchHasVoted(), refetchVoteChoice()]);
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setPendingAction(null);
    }
  };

  const handleExecute = async () => {
    if (!isConnected || !isMember) {
      toast.error("Only verified club members can execute approved payouts.");
      return;
    }

    setPendingAction("execute");
    const toastId = toast.loading("Confirm treasury payout execution in MetaMask...");

    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "executeProposal",
        args: [proposal.id],
      });

      toast.loading("Transferring funds from treasury...", { id: toastId });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      setExecTxHash(hash);
      toast.success(
        `Payout of ${formatEth(proposal.amount)} ETH sent to ${shortenAddress(proposal.recipient)}!`,
        { id: toastId }
      );
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setPendingAction(null);
    }
  };

  const handleCancel = async () => {
    setPendingAction("cancel");
    const toastId = toast.loading("Confirm proposal cancellation in MetaMask...");
    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "cancelProposal",
        args: [proposal.id],
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      toast.success("Proposal canceled.", { id: toastId });
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setPendingAction(null);
    }
  };

  const recipientUrl = getExplorerAddressUrl(chain?.id, proposal.recipient);
  const execExplorerUrl = execTxHash ? getExplorerTxUrl(chain?.id, execTxHash) : null;

  return (
    <article
      className={`rounded-2xl border bg-white p-6 shadow-sm transition ${
        status === "ready"
          ? "border-emerald-300 ring-2 ring-emerald-500/15"
          : "border-slate-200"
      }`}
    >
      {/* Top Row: ID, Category, Status, Amount */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
              #{proposal.id.toString()}
            </span>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {category}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <h3 className="text-lg font-bold text-slate-900">{proposal.title}</h3>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Requested Payout
          </span>
          <span className="text-base font-bold text-slate-900">
            {formatEth(proposal.amount)} ETH
          </span>
        </div>
      </div>

      {/* Description */}
      <p className="mt-3 text-sm leading-relaxed text-slate-600">{body}</p>

      {/* Metadata Row */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-100 py-3 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-slate-400" />
          <span>Proposer:</span>
          <span className="font-mono font-medium text-slate-700">
            {shortenAddress(proposal.proposer)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span>Recipient:</span>
          {recipientUrl ? (
            <a
              href={recipientUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono font-medium text-indigo-600 hover:underline"
            >
              {shortenAddress(proposal.recipient)}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span className="font-mono font-medium text-slate-700">
              {shortenAddress(proposal.recipient)}
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5 font-medium text-slate-700">
          <Clock className="h-3.5 w-3.5 text-indigo-500" />
          <span>{formatCountdown(proposal.deadline, nowSec)}</span>
        </div>
      </div>

      {/* Vote Breakdown & Quorum */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Vote Breakdown */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Vote Breakdown</span>
            <span className="text-slate-500">{totalVotesNum} total votes</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {totalVotesNum > 0 && (
              <>
                <div
                  style={{ width: `${forPct}%` }}
                  className="bg-emerald-500 transition-all"
                  title={`For: ${proposal.votesFor.toString()}`}
                />
                <div
                  style={{ width: `${againstPct}%` }}
                  className="bg-rose-500 transition-all"
                  title={`Against: ${proposal.votesAgainst.toString()}`}
                />
                <div
                  style={{ width: `${abstainPct}%` }}
                  className="bg-slate-400 transition-all"
                  title={`Abstain: ${proposal.votesAbstain.toString()}`}
                />
              </>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            <span className="font-semibold text-emerald-700">
              For: {proposal.votesFor.toString()}
            </span>
            <span className="font-semibold text-rose-700">
              Against: {proposal.votesAgainst.toString()}
            </span>
            <span className="font-medium text-slate-600">
              Abstain: {proposal.votesAbstain.toString()}
            </span>
          </div>
        </div>

        {/* Quorum Indicator */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Quorum (30% of members)</span>
            <span
              className={`font-semibold ${
                quorumReached ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {totalVotes.toString()} / {quorumRequired.toString()} required
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              style={{ width: `${quorumProgressPct}%` }}
              className={`h-full transition-all ${
                quorumReached ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {quorumReached
              ? "Quorum reached — majority For > Against decides outcome"
              : `Needs ${Math.max(0, quorumNum - totalVotesNum)} more vote(s) to reach quorum`}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
        {/* Voting Controls */}
        {status === "active" && (
          <div className="flex flex-wrap items-center gap-2">
            {userHasVoted ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700">
                <CheckCircle2 className="h-4 w-4" />
                You voted:{" "}
                {userVoteChoice !== undefined
                  ? VOTE_LABELS[Number(userVoteChoice)] ?? "Recorded"
                  : "Recorded"}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleVote(1)}
                  disabled={!isMember || pendingAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pendingAction === "vote-1" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ThumbsUp className="h-3.5 w-3.5" />
                  )}
                  Vote For
                </button>
                <button
                  type="button"
                  onClick={() => handleVote(0)}
                  disabled={!isMember || pendingAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pendingAction === "vote-0" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ThumbsDown className="h-3.5 w-3.5" />
                  )}
                  Vote Against
                </button>
                <button
                  type="button"
                  onClick={() => handleVote(2)}
                  disabled={!isMember || pendingAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {pendingAction === "vote-2" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MinusCircle className="h-3.5 w-3.5" />
                  )}
                  Abstain
                </button>
              </>
            )}

            {canCancel && (
              <button
                type="button"
                onClick={handleCancel}
                disabled={pendingAction !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                {pendingAction === "cancel" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Ban className="h-3.5 w-3.5" />
                )}
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Execute Payout Button */}
        {status === "ready" && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
            <span className="text-xs font-semibold text-emerald-900">
              Proposal passed! Quorum and majority approval met.
            </span>
            <button
              type="button"
              onClick={handleExecute}
              disabled={!isMember || pendingAction !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {pendingAction === "execute" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              {pendingAction === "execute" ? "Executing..." : "Execute Payout"}
            </button>
          </div>
        )}

        {/* Executed Transaction Confirmation */}
        {(status === "executed" || execTxHash) && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-teal-700" />
              Payout of {formatEth(proposal.amount)} ETH disbursed to{" "}
              <span className="font-mono">{shortenAddress(proposal.recipient)}</span>
            </span>
            {execTxHash && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-teal-700">
                  Tx: {shortenAddress(execTxHash)}
                </span>
                {execExplorerUrl && (
                  <a
                    href={execExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-teal-800 underline"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
