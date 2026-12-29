"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Loader2,
  AlertCircle,
  Lightbulb,
  BookOpen,
  ChevronRight,
} from "lucide-react";
import { getSessionStatus, getSessionFacts } from "@/lib/api";
import { SEED_FACTS } from "@/lib/facts";
import { useUploadStore } from "@/lib/store";

// ────────────────────────────────────────────────────────────────
// Status labels that cycle as processing progresses
// ────────────────────────────────────────────────────────────────
const STATUS_LABELS = [
  "Parsing your materials…",
  "Extracting text and structure…",
  "Building your content map…",
  "Analyzing relationships…",
  "Almost ready…",
];

// ────────────────────────────────────────────────────────────────
// Progress Ring SVG Component
// ────────────────────────────────────────────────────────────────
function ProgressRing({ percent }: { percent: number }) {
  const radius = 58;
  const stroke = 6;
  const normalizedRadius = radius - stroke;
  const circumference = normalizedRadius * 2 * Math.PI;
  const offset = circumference - (percent / 100) * circumference;
  const isDone = percent >= 100;

  return (
    <div className="relative w-36 h-36">
      <svg width="100%" height="100%" viewBox="0 0 116 116" className="-rotate-90">
        {/* Background circle */}
        <circle
          cx="58"
          cy="58"
          r={normalizedRadius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
        />
        {/* Progress circle */}
        <circle
          cx="58"
          cy="58"
          r={normalizedRadius}
          fill="none"
          stroke={isDone ? "#10b981" : "url(#progressGradient)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
        <defs>
          <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
      </svg>
      {/* Center text */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className={`text-2xl font-bold transition-colors ${
            isDone ? "text-emerald-400" : "text-white"
          }`}
        >
          {Math.round(percent)}%
        </span>
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────
// File Status Pill
// ────────────────────────────────────────────────────────────────
function FilePill({ name, status }: { name: string; status: string }) {
  const displayName = name.length > 25 ? name.slice(0, 22) + "…" : name;
  const isDone = status === "done";
  const isError = status === "error";

  return (
    <span
      className={`
        inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium
        transition-all duration-500
        ${isDone ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30" : ""}
        ${isError ? "bg-red-500/20 text-red-300 border border-red-500/30" : ""}
        ${!isDone && !isError ? "bg-white/10 text-gray-400 border border-white/10" : ""}
      `}
    >
      {isDone && <CheckCircle2 className="w-3 h-3" />}
      {isError && <AlertCircle className="w-3 h-3" />}
      {!isDone && !isError && <Loader2 className="w-3 h-3 animate-spin" />}
      {displayName}
    </span>
  );
}

// ────────────────────────────────────────────────────────────────
// Facts Card with dot indicators
// ────────────────────────────────────────────────────────────────
function FactsCard({ facts, activeIndex }: { facts: string[]; activeIndex: number }) {
  return (
    <div className="w-full max-w-lg mx-auto">
      <div className="flex items-center gap-2 mb-3">
        <Lightbulb className="w-4 h-4 text-amber-400" />
        <span className="text-xs font-medium text-amber-300/80 uppercase tracking-wider">
          Did you know?
        </span>
      </div>

      <div className="relative h-24 overflow-hidden">
        {facts.map((fact, i) => (
          <p
            key={i}
            className={`
              absolute inset-0 text-sm text-gray-300 leading-relaxed
              transition-all duration-500 ease-in-out
              ${i === activeIndex ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}
            `}
          >
            {fact}
          </p>
        ))}
      </div>

      {/* Dot indicators */}
      <div className="flex justify-center gap-1.5 mt-4">
        {facts.map((_, i) => (
          <div
            key={i}
            className={`
              w-1.5 h-1.5 rounded-full transition-all duration-300
              ${i === activeIndex ? "bg-indigo-400 w-4" : "bg-white/20"}
            `}
          />
        ))}
      </div>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────
// Main Processing Page
// ────────────────────────────────────────────────────────────────
export default function ProcessingPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const clearAll = useUploadStore((s) => s.clearAll);
  const updateFromSession = useUploadStore((s) => s.updateFromSession);

  // ─── Facts state ───
  const [facts, setFacts] = useState<string[]>(SEED_FACTS);
  const [factIndex, setFactIndex] = useState(0);
  const [tier2Loaded, setTier2Loaded] = useState(false);

  // ─── Visual progress (aesthetically paced) ───
  const [visualPercent, setVisualPercent] = useState(5);
  const [statusLabel, setStatusLabel] = useState(STATUS_LABELS[0]);

  // ─── Poll session status every 2 seconds ───
  const { data: sessionData } = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => getSessionStatus(sessionId),
    refetchInterval: 2000,
    enabled: !!sessionId,
  });

  // ─── Fetch Tier 2 facts (fire-and-forget) ───
  useEffect(() => {
    if (!sessionId || tier2Loaded) return;
    getSessionFacts(sessionId).then((tier2) => {
      if (tier2.length > 0) {
        setFacts(tier2);
        setFactIndex(0);
        setTier2Loaded(true);
      }
    });
  }, [sessionId, tier2Loaded]);

  // ─── Cycle facts every 5 seconds ───
  useEffect(() => {
    const timer = setInterval(() => {
      setFactIndex((prev) => (prev + 1) % facts.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [facts.length]);

  // ─── Update visual progress ───
  useEffect(() => {
    if (!sessionData) return;

    const { total_items, done, processing, status } = sessionData;
    let realPercent = total_items > 0 ? (done / total_items) * 100 : 0;

    // Ease the visual progress so it doesn't jump
    if (status === "done" || status === "done_with_errors") {
      realPercent = 100;
    } else if (processing > 0 && realPercent < 20) {
      realPercent = Math.max(realPercent, 15);
    }

    setVisualPercent((prev) => {
      // Polling stops changing sessionData once finished, so don't ease the last step
      if (realPercent === 100) return 100;
      // Never go backwards, and smooth the jump
      const target = Math.max(prev, realPercent);
      return prev + (target - prev) * 0.3;
    });

    // Update status label based on progress
    const labelIndex = Math.min(
      Math.floor((realPercent / 100) * STATUS_LABELS.length),
      STATUS_LABELS.length - 1
    );
    setStatusLabel(STATUS_LABELS[labelIndex]);
  }, [sessionData]);

  // ─── Keep the upload queue's statuses in step ───
  useEffect(() => {
    if (sessionData) updateFromSession(sessionData);
  }, [sessionData, updateFromSession]);

  // ─── Navigate on completion ───
  useEffect(() => {
    if (!sessionData) return;
    if (sessionData.status === "done") {
      const timer = setTimeout(() => {
        router.push(`/roadmap/${sessionId}`);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [sessionData, sessionId, router]);

  const isDone = sessionData?.status === "done";
  const hasErrors = sessionData?.status === "done_with_errors";
  const failedItems: { id: string; original_name: string; error_message?: string }[] = hasErrors
    ? sessionData.items.filter((i: { status: string }) => i.status === "error")
    : [];
  const canContinue = isDone || (hasErrors && sessionData.done > 0);
  const allFailed = hasErrors && !canContinue;

  const handleStartOver = () => {
    clearAll();
    router.push("/");
  };

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center">
      {/* Background */}
      <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-purple-950/20 pointer-events-none" />

      <div className="relative w-full max-w-xl mx-auto px-6 py-16 text-center space-y-10">
        {/* Logo */}
        <div className="flex items-center justify-center gap-2 mb-2">
          <BookOpen className="w-6 h-6 text-indigo-400" />
          <h1 className="text-2xl font-bold">
            <span className="text-white">VaultFlow</span>
            <span className="text-indigo-400">.ai</span>
          </h1>
        </div>

        {/* Status label */}
        <p className="text-sm font-medium text-gray-400 animate-fade-in">
          {isDone
            ? "✨ Your materials are ready!"
            : hasErrors
            ? canContinue
              ? "Some of your materials couldn't be processed."
              : "None of your materials could be processed."
            : statusLabel}
        </p>

        {/* Progress ring */}
        {!allFailed && (
          <div className="flex justify-center">
            <ProgressRing percent={visualPercent} />
          </div>
        )}

        {/* Progress bar */}
        {!allFailed && (
          <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${
                isDone
                  ? "bg-emerald-500"
                  : "bg-gradient-to-r from-indigo-500 to-purple-500"
              }`}
              style={{ width: `${Math.min(visualPercent, 100)}%` }}
            />
          </div>
        )}

        {/* File status pills */}
        {sessionData?.items && (
          <div className="flex flex-wrap justify-center gap-2">
            {sessionData.items.map((item: { id: string; original_name: string; status: string }) => (
              <FilePill key={item.id} name={item.original_name} status={item.status} />
            ))}
          </div>
        )}

        {/* Failed items */}
        {failedItems.length > 0 && (
          <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-left text-sm text-red-300 space-y-2">
            {failedItems.map((item) => (
              <p key={item.id} className="break-words">
                <span className="font-medium">{item.original_name}</span>
                {item.error_message ? `: ${item.error_message}` : ""}
              </p>
            ))}
          </div>
        )}

        {/* Facts card */}
        <FactsCard facts={facts} activeIndex={factIndex} />

        {/* Done CTA */}
        {canContinue && (
          <button
            onClick={() => router.push(`/roadmap/${sessionId}`)}
            className="
              inline-flex items-center gap-2 px-6 py-3 rounded-xl
              bg-gradient-to-r from-emerald-600 to-emerald-500
              hover:from-emerald-500 hover:to-emerald-400
              text-white font-semibold
              transition-all duration-300 shadow-lg shadow-emerald-500/20
              animate-fade-in
            "
          >
            {hasErrors ? "Continue Without Them" : "View Your Roadmap"}
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {hasErrors && (
          <button
            onClick={handleStartOver}
            className="block mx-auto text-sm text-gray-400 hover:text-white transition-colors"
          >
            Start over with new materials
          </button>
        )}
      </div>
    </main>
  );
}
