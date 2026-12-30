"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useAccount, useReadContract, useReadContracts } from "wagmi";
import { CreateProposalPanel } from "@/components/CreateProposalPanel";
import { MemberRosterPanel } from "@/components/MemberRosterPanel";
import { Navbar } from "@/components/Navbar";
import { ProposalsFeed } from "@/components/ProposalsFeed";
import { TreasuryOverview } from "@/components/TreasuryOverview";
import {
  CONTRACT_ADDRESS,
  STUDENT_CLUB_DAO_ABI,
  isContractConfigured,
  type OnChainProposal,
} from "@/lib/contract";

export default function HomePage() {
  const { address } = useAccount();
  const configured = isContractConfigured();

  const {
    data: daoSummary,
    isLoading,
    isFetching,
    refetch: refetchSummary,
  } = useReadContracts({
    contracts: [
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "getTreasuryBalance",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "memberCount",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "getQuorumRequired",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "totalFundsDisbursed",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "owner",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "getMembers",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "getAllProposals",
      },
      {
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "openMembership",
      },
    ],
    query: {
      enabled: configured,
      refetchInterval: 10_000,
    },
  });

  const { data: memberFlag, refetch: refetchMembership } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: STUDENT_CLUB_DAO_ABI,
    functionName: "isMember",
    args: address ? [address] : undefined,
    query: {
      enabled: configured && Boolean(address),
    },
  });

  const refreshAll = useCallback(() => {
    void refetchSummary();
    if (address) void refetchMembership();
  }, [address, refetchMembership, refetchSummary]);

  const treasuryBalance = (daoSummary?.[0]?.result as bigint | undefined) ?? 0n;
  const memberCount = (daoSummary?.[1]?.result as bigint | undefined) ?? 0n;
  const quorumRequired = (daoSummary?.[2]?.result as bigint | undefined) ?? 0n;
  const totalFundsDisbursed = (daoSummary?.[3]?.result as bigint | undefined) ?? 0n;
  const ownerAddress = daoSummary?.[4]?.result as `0x${string}` | undefined;
  const members =
    (daoSummary?.[5]?.result as readonly `0x${string}`[] | undefined) ?? [];
  const proposals =
    (daoSummary?.[6]?.result as readonly OnChainProposal[] | undefined) ?? [];
  const openMembership = Boolean(daoSummary?.[7]?.result);

  const isOwner = Boolean(
    address && ownerAddress && address.toLowerCase() === ownerAddress.toLowerCase()
  );
  const isMember = Boolean(memberFlag) || isOwner || (Boolean(address) && openMembership);

  const activeProposalsCount = useMemo(() => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    return proposals.filter(
      (p) => !p.executed && !p.canceled && now < p.deadline
    ).length;
  }, [proposals]);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar isOwner={isOwner} isMember={isMember} />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {!configured && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Smart Contract Address Not Configured</p>
              <p className="mt-1 text-xs text-amber-900">
                Deploy <code className="rounded bg-amber-100 px-1 py-0.5">StudentClubDAO.sol</code> and set{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5">
                  NEXT_PUBLIC_CONTRACT_ADDRESS
                </code>{" "}
                in <code className="rounded bg-amber-100 px-1 py-0.5">frontend/.env.local</code>, then restart the dev server.
              </p>
            </div>
          </div>
        )}

        {/* Sync Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-800">DAO Contract:</span>
            <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {CONTRACT_ADDRESS}
            </code>
          </div>
          <button
            type="button"
            onClick={refreshAll}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            {isLoading ? "Loading..." : "Refresh On-Chain Data"}
          </button>
        </div>

        {/* Treasury Overview Cards + Fund Modal */}
        <TreasuryOverview
          treasuryBalance={treasuryBalance}
          memberCount={memberCount}
          quorumRequired={quorumRequired}
          activeProposalsCount={activeProposalsCount}
          totalFundsDisbursed={totalFundsDisbursed}
          onRefresh={refreshAll}
        />

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Proposals Feed */}
          <div className="lg:col-span-7 xl:col-span-8">
            <ProposalsFeed
              proposals={[...proposals]}
              memberCount={memberCount}
              quorumRequired={quorumRequired}
              isMember={isMember}
              isOwner={isOwner}
              onRefresh={refreshAll}
            />
          </div>

          {/* Right: Create Proposal + Member Roster & Admin */}
          <div className="space-y-6 lg:col-span-5 xl:col-span-4">
            <CreateProposalPanel
              isMember={isMember}
              treasuryBalance={treasuryBalance}
              onRefresh={refreshAll}
            />
            <MemberRosterPanel
              members={members}
              ownerAddress={ownerAddress}
              isOwner={isOwner}
              onRefresh={refreshAll}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
