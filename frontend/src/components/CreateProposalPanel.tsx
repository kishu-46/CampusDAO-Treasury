"use client";

import { FilePlus2, Loader2, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { isAddress, parseEther } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { CONTRACT_ADDRESS, STUDENT_CLUB_DAO_ABI, isContractConfigured } from "@/lib/contract";
import { extractErrorMessage, formatEth } from "@/lib/format";

interface CreateProposalPanelProps {
  isMember: boolean;
  treasuryBalance: bigint;
  onRefresh: () => void;
}

const CATEGORIES = [
  "Hackathon Budget",
  "Event Venue",
  "Hardware Kits",
  "Workshops & Speakers",
  "Cloud & Software",
  "Club Operations",
];

export function CreateProposalPanel({
  isMember,
  treasuryBalance,
  onRefresh,
}: CreateProposalPanelProps) {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [recipient, setRecipient] = useState("");
  const [amountEth, setAmountEth] = useState("0.25");
  const [durationValue, setDurationValue] = useState("10");
  const [durationUnit, setDurationUnit] = useState<"minutes" | "hours">("minutes");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isConnected || !isMember) {
      toast.error("Only verified club members can submit proposals.");
      return;
    }
    if (!isContractConfigured()) {
      toast.error("Contract address is not configured.");
      return;
    }
    if (!title.trim()) {
      toast.error("Please enter a proposal title.");
      return;
    }
    if (!isAddress(recipient.trim())) {
      toast.error("Please enter a valid recipient Ethereum address.");
      return;
    }

    let amountWei: bigint;
    try {
      amountWei = parseEther(amountEth.trim());
      if (amountWei <= 0n) throw new Error("Must be > 0");
    } catch {
      toast.error("Enter a valid ETH amount greater than 0.");
      return;
    }

    if (amountWei > treasuryBalance) {
      toast.error(
        `Requested ${amountEth} ETH exceeds treasury balance (${formatEth(treasuryBalance)} ETH).`
      );
      return;
    }

    const parsedDuration = Number(durationValue);
    if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
      toast.error("Voting duration must be greater than 0.");
      return;
    }

    const durationInMinutes = BigInt(
      Math.max(1, Math.round(durationUnit === "hours" ? parsedDuration * 60 : parsedDuration))
    );

    const formattedDesc = `${category} | ${description.trim() || "Club treasury expense proposal."}`;

    setIsSubmitting(true);
    const toastId = toast.loading("Confirm proposal submission in MetaMask...");
    try {
      const hash = await writeContractAsync({
        address: CONTRACT_ADDRESS,
        abi: STUDENT_CLUB_DAO_ABI,
        functionName: "createProposal",
        args: [
          title.trim(),
          formattedDesc,
          recipient.trim() as `0x${string}`,
          amountWei,
          durationInMinutes,
        ],
      });

      toast.loading("Waiting for proposal confirmation...", { id: toastId });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      toast.success("Proposal created on-chain!", { id: toastId });
      setTitle("");
      setDescription("");
      setRecipient("");
      onRefresh();
    } catch (error) {
      toast.error(extractErrorMessage(error), { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
            <FilePlus2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Create Expense Proposal</h3>
            <p className="text-xs text-slate-500">
              Submit a funding request for member voting
            </p>
          </div>
        </div>
      </div>

      {!isConnected || !isMember ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Verified Member Access Required</p>
            <p className="mt-0.5 text-amber-800">
              {!isConnected
                ? "Connect your MetaMask wallet to check membership and submit proposals."
                : "Your connected wallet is currently a Guest. Ask the Club Admin to add your address to the verified roster."}
            </p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Proposal Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Spring Hackathon Venue Deposit"
            disabled={!isMember || isSubmitting}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={!isMember || isSubmitting}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Amount (ETH)
            </label>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={amountEth}
              onChange={(e) => setAmountEth(e.target.value)}
              disabled={!isMember || isSubmitting}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
              required
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Description & Breakdown
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explain vendor details, itemized costs, and student impact..."
            disabled={!isMember || isSubmitting}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Recipient Wallet Address
            </label>
            {address && isMember && (
              <button
                type="button"
                onClick={() => setRecipient(address)}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                Use my address
              </button>
            )}
          </div>
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="0x..."
            disabled={!isMember || isSubmitting}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
            required
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Voting Duration (Demo-Friendly)
          </label>
          <div className="flex gap-2">
            <input
              type="number"
              min="1"
              step="1"
              value={durationValue}
              onChange={(e) => setDurationValue(e.target.value)}
              disabled={!isMember || isSubmitting}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
              required
            />
            <select
              value={durationUnit}
              onChange={(e) => setDurationUnit(e.target.value as "minutes" | "hours")}
              disabled={!isMember || isSubmitting}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Use 1–5 minutes for live class demos or hours/days for real club votes.
          </p>
        </div>

        <button
          type="submit"
          disabled={!isMember || isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSubmitting ? "Submitting Proposal..." : "Submit Proposal"}
        </button>
      </form>
    </div>
  );
}
