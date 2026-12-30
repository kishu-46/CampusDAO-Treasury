"use client";

import {
  ExternalLink,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { isAddress, type Address } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { CONTRACT_ADDRESS, STUDENT_CLUB_DAO_ABI, isContractConfigured } from "@/lib/contract";
import { extractErrorMessage, shortenAddress } from "@/lib/format";
import { getExplorerAddressUrl } from "@/lib/wagmi";

interface MemberRosterPanelProps {
  members: readonly Address[];
  ownerAddress?: Address;
  isOwner: boolean;
  onRefresh: () => void;
}

export function MemberRosterPanel({
  members,
  ownerAddress,
  isOwner,
  onRefresh,
}: MemberRosterPanelProps) {
  const { address: connectedAddress, chain } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [inputAddresses, setInputAddresses] = useState("");
  const [newOwner, setNewOwner] = useState(process.env.NEXT_PUBLIC_ADMIN_ADDRESS || "");
  const [isAdding, setIsAdding] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [removingAddress, setRemovingAddress] = useState<string | null>(null);

  const handleAddMembers = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) {
      toast.error("Only the Club Admin (contract owner) can add members.");
      return;
    }
    if (!isContractConfigured()) {
      toast.error("Contract address is not configured.");
      return;
    }

    const parsed = inputAddresses
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (parsed.length === 0) {
      toast.error("Enter at least one wallet address.");
      return;
    }

    const invalid = parsed.filter((addr) => !isAddress(addr));
    if (invalid.length > 0) {
      toast.error(`Invalid Ethereum address: ${invalid[0]}`);
      return;
    }

    setIsAdding(true);
    const toastId = toast.loading(
      parsed.length > 1
        ? `Confirm batch adding ${parsed.length} members in MetaMask...`
        : "Confirm adding member in MetaMask..."
    );

    try {
      const hash =
        parsed.length === 1
          ? await writeContractAsync({
              address: CONTRACT_ADDRESS,
              abi: STUDENT_CLUB_DAO_ABI,
              functionName: "addMember",
              args: [parsed[0] as Address],
            })
          : await writeContractAsync({
              address: CONTRACT_ADDRESS,
              abi: STUDENT_CLUB_DAO_ABI,
              functionName: "batchAddMembers",
              args: [parsed as Address[]],
            });

      toast.loading("Waiting for confirmation...", { id: toastId });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      toast.success(
        parsed.length === 1
          ? `Added member ${shortenAddress(parsed[0])}`
          : `Batch-added ${parsed.length} members`,
        { id: toastId }
      );
      setInputAddresses("");
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveMember = async (member: Address) => {
    if (!isOwner) return;
    setRemovingAddress(member);
    const toastId = toast.loading(
      `Confirm removing ${shortenAddress(member)} in MetaMask...`
    );

    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "removeMember",
        args: [member],
      });

      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      toast.success(`Removed ${shortenAddress(member)}`, { id: toastId });
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setRemovingAddress(null);
    }
  };

  const handleTransferOwnership = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    if (!isAddress(newOwner.trim())) {
      toast.error("Enter a valid new admin wallet address.");
      return;
    }
    if (newOwner.trim().toLowerCase() === ownerAddress?.toLowerCase()) {
      toast.error("That wallet is already the admin.");
      return;
    }

    setIsTransferring(true);
    const toastId = toast.loading("Confirm admin transfer in MetaMask...");
    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "transferOwnership",
        args: [newOwner.trim() as Address],
      });
      toast.loading("Waiting for ownership transfer confirmation...", { id: toastId });
      if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
      toast.success("Admin transferred. The new admin is now a verified member.", { id: toastId });
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setIsTransferring(false);
    }
  };

  const handleRemoveAllMembers = async () => {
    if (!isOwner || !ownerAddress) return;
    const toRemove = members.filter(
      (member) => member.toLowerCase() !== ownerAddress.toLowerCase()
    );
    if (toRemove.length === 0) {
      toast.info("There are no other members to remove.");
      return;
    }

    setIsClearing(true);
    const toastId = toast.loading(`Removing ${toRemove.length} member(s). Confirm each transaction in MetaMask...`);
    let removed = 0;
    try {
      for (const member of toRemove) {
        const hash = await writeContractAsync({
          address: CONTRACT_ADDRESS,
          abi: STUDENT_CLUB_DAO_ABI,
          functionName: "removeMember",
          args: [member],
        });
        if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
        removed += 1;
      }
      toast.success("Removed all other members. The contract owner remains a member.", { id: toastId });
      onRefresh();
    } catch (error) {
      toast.error(`Removed ${removed} of ${toRemove.length}; ${extractErrorMessage(error)}`, { id: toastId });
      onRefresh();
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-violet-50 p-2 text-violet-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Verified Member Roster
            </h3>
            <p className="text-xs text-slate-500">
              {members.length} active wallet{members.length === 1 ? "" : "s"} with 1-vote governance rights
            </p>
          </div>
        </div>
      </div>

      {/* Admin Onboarding Panel (visible only to contract owner) */}
      {isOwner && (
        <>
        <form
          onSubmit={handleAddMembers}
          className="mt-4 rounded-xl border border-violet-200 bg-violet-50/60 p-4"
        >
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-violet-900">
            <ShieldCheck className="h-4 w-4 text-violet-600" />
            Admin Panel — Onboard Club Members
          </div>
          <textarea
            rows={2}
            value={inputAddresses}
            onChange={(e) => setInputAddresses(e.target.value)}
            placeholder="Paste wallet address (or comma/newline-separated addresses for batch add)..."
            disabled={isAdding}
            className="w-full rounded-xl border border-violet-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
          />
          <button
            type="submit"
            disabled={isAdding || isClearing || isTransferring}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            {isAdding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            {isAdding ? "Processing..." : "Add / Batch Add Members"}
          </button>
        </form>
        <form onSubmit={handleTransferOwnership} className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
          <div className="mb-2 text-xs font-bold text-indigo-900">Transfer Club Admin</div>
          <p className="mb-2 text-[11px] text-indigo-800">The current admin must confirm this transaction. The new admin wallet is automatically added as a verified member.</p>
          <input
            type="text"
            value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)}
            placeholder="New admin wallet address"
            disabled={isTransferring}
            className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <button type="submit" disabled={isTransferring} className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            {isTransferring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            {isTransferring ? "Transferring..." : "Transfer Admin Role"}
          </button>
        </form>
        <button
          type="button"
          onClick={handleRemoveAllMembers}
          disabled={isClearing || isAdding || isTransferring || members.length <= 1}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
        >
          {isClearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          {isClearing ? "Removing Members..." : "Remove All Members Except Admin"}
        </button>
        </>
      )}

      {/* Member List */}
      <ul className="mt-4 max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {members.length === 0 ? (
          <li className="py-6 text-center text-xs text-slate-500">
            No verified members loaded yet.
          </li>
        ) : (
          members.map((member) => {
            const isMemberOwner =
              ownerAddress?.toLowerCase() === member.toLowerCase();
            const isYou =
              connectedAddress?.toLowerCase() === member.toLowerCase();
            const explorerUrl = getExplorerAddressUrl(chain?.id, member);

            return (
              <li
                key={member}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {explorerUrl ? (
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 truncate font-mono font-medium text-slate-800 hover:text-indigo-600 hover:underline"
                      >
                        {shortenAddress(member)}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="truncate font-mono font-medium text-slate-800">
                        {shortenAddress(member)}
                      </span>
                    )}

                    {isMemberOwner && (
                      <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                        Admin
                      </span>
                    )}
                    {isYou && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        You
                      </span>
                    )}
                  </div>
                </div>

                {isOwner && !isMemberOwner && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(member)}
                    disabled={removingAddress === member}
                    title="Remove member"
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                  >
                    {removingAddress === member ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
