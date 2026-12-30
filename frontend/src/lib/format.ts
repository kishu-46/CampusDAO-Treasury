import { formatEther } from "viem";

export function shortenAddress(address?: string | null): string {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatEth(wei: bigint | undefined, maxDecimals = 4): string {
  if (wei === undefined) return "0";
  const raw = formatEther(wei);
  const [intPart, decPart] = raw.split(".");
  if (!decPart) return intPart;
  const trimmed = decPart.slice(0, maxDecimals).replace(/0+$/, "");
  return trimmed ? `${intPart}.${trimmed}` : intPart;
}

export function parseProposalDescription(raw: string): {
  category: string;
  body: string;
} {
  const pipeMatch = raw.match(/^([^|\n]{2,32})\s*\|\s*([\s\S]+)$/);
  if (pipeMatch) {
    return { category: pipeMatch[1].trim(), body: pipeMatch[2].trim() };
  }
  const bracketMatch = raw.match(/^\[([^\]]{2,32})\]\s*([\s\S]+)$/);
  if (bracketMatch) {
    return { category: bracketMatch[1].trim(), body: bracketMatch[2].trim() };
  }
  return { category: "General", body: raw };
}

export function formatCountdown(deadlineSec: bigint, nowSec: number): string {
  const diff = Number(deadlineSec) - nowSec;
  if (diff <= 0) return "Voting ended";

  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  const seconds = diff % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m left`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s left`;
  if (minutes > 0) return `${minutes}m ${seconds}s left`;
  return `${seconds}s left`;
}

const CONTRACT_ERROR_MESSAGES: Record<string, string> = {
  NotMember: "Only verified club members can perform this action.",
  AlreadyMember: "This wallet address is already a verified club member.",
  CannotRemoveOwner: "The contract owner/admin cannot be removed from membership.",
  InvalidAddress: "Please provide a valid non-zero Ethereum address.",
  InvalidAmount: "Amount must be greater than zero.",
  EmptyTitle: "Proposal title cannot be empty.",
  InvalidDuration: "Voting duration must be at least 1 minute.",
  InsufficientTreasury: "Requested amount exceeds the current DAO treasury balance.",
  InvalidProposal: "Proposal ID does not exist.",
  VotingClosed: "The voting window for this proposal has already ended.",
  VotingStillActive: "Voting is still active. Wait until the deadline passes to execute.",
  AlreadyVoted: "You have already cast your vote on this proposal.",
  InvalidVoteOption: "Invalid vote option selected.",
  ProposalAlreadyFinalized: "This proposal has already been executed or canceled.",
  QuorumNotReached: "Quorum (30% of members) was not reached for this proposal.",
  ProposalDefeated: "Proposal did not achieve majority approval (For > Against).",
  UnauthorizedCancellation: "Only the proposer or club admin can cancel this proposal.",
  TransferFailed: "ETH transfer to the recipient failed.",
  OwnableUnauthorizedAccount: "Only the club admin (contract owner) can perform this action.",
};

export function extractErrorMessage(error: unknown): string {
  if (!error) return "Transaction failed.";
  const raw =
    typeof error === "object" && error !== null && "shortMessage" in error
      ? String((error as { shortMessage?: unknown }).shortMessage)
      : error instanceof Error
        ? error.message
        : String(error);

  if (/User rejected|User denied|rejected the request/i.test(raw)) {
    return "Transaction rejected in MetaMask.";
  }

  for (const [key, friendly] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (raw.includes(key)) {
      return friendly;
    }
  }

  return raw.length > 160 ? `${raw.slice(0, 157)}...` : raw;
}
