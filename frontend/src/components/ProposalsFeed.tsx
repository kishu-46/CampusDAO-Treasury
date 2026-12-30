"use client";

import { Inbox } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { type OnChainProposal } from "@/lib/contract";
import { ProposalCard, computeProposalStatus } from "@/components/ProposalCard";

type TabKey = "active" | "ready" | "executed" | "defeated";

interface ProposalsFeedProps {
  proposals: OnChainProposal[];
  memberCount: bigint;
  quorumRequired: bigint;
  isMember: boolean;
  isOwner: boolean;
  onRefresh: () => void;
}

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "active", label: "Active" },
  { key: "ready", label: "Ready to Execute" },
  { key: "executed", label: "Executed" },
  { key: "defeated", label: "Defeated" },
];

export function ProposalsFeed({
  proposals,
  memberCount,
  quorumRequired,
  isMember,
  isOwner,
  onRefresh,
}: ProposalsFeedProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("active");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const interval = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const grouped = useMemo(() => {
    const buckets: Record<TabKey, OnChainProposal[]> = {
      active: [],
      ready: [],
      executed: [],
      defeated: [],
    };

    // Show newest proposals first
    const ordered = [...proposals].reverse();
    for (const proposal of ordered) {
      const status = computeProposalStatus(proposal, memberCount, nowSec);
      if (status === "active") buckets.active.push(proposal);
      else if (status === "ready") buckets.ready.push(proposal);
      else if (status === "executed") buckets.executed.push(proposal);
      else buckets.defeated.push(proposal); // defeated or canceled
    }
    return buckets;
  }, [proposals, memberCount, nowSec]);

  const currentList = grouped[activeTab];

  return (
    <section aria-label="Proposals Feed" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Governance Proposals</h2>
          <p className="text-sm text-slate-500">
            Vote transparently with 1-member-1-vote ballots and execute passed payouts
          </p>
        </div>
      </div>

      {/* Filterable Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {TABS.map((tab) => {
          const count = grouped[tab.key].length;
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-initial ${
                isSelected
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  isSelected
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Proposal Cards */}
      {currentList.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="rounded-full bg-slate-100 p-3 text-slate-400">
            <Inbox className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-700">
            No proposals in &ldquo;{TABS.find((t) => t.key === activeTab)?.label}&rdquo;
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            {activeTab === "active"
              ? "Verified club members can create an expense proposal using the form."
              : "Proposals move into this tab automatically as voting deadlines finish or payouts execute."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {currentList.map((proposal) => (
            <ProposalCard
              key={proposal.id.toString()}
              proposal={proposal}
              memberCount={memberCount}
              quorumRequired={quorumRequired}
              nowSec={nowSec}
              isMember={isMember}
              isOwner={isOwner}
              onRefresh={onRefresh}
            />
          ))}
        </div>
      )}
    </section>
  );
}
