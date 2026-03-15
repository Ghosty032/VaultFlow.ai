"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import {
  BookOpen,
  Clock,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Sparkles,
  BarChart3,
  Target,
  Loader2,
  AlertCircle,
  ArrowLeft,
} from "lucide-react";
import { generateRoadmap, getRoadmap } from "@/lib/api";
import dynamic from "next/dynamic";
import ChatPanel from "@/components/ChatPanel";

const ConceptGraph = dynamic(() => import("@/components/ConceptGraph"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[500px] rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center">
      <p className="text-gray-500 text-sm">Loading graph…</p>
    </div>
  ),
});

/* ---------- types ---------- */

interface RoadmapStep {
  step: number;
  concept: string;
  pointer: string;
  summary: string;
  requires: string[];
  prerequisite_for: string[];
  estimated_minutes: number;
  difficulty: "beginner" | "intermediate" | "advanced";
}

interface GraphNode {
  id: string;
  description: string;
  pointers: string[];
  in_degree: number;
  out_degree: number;
}

interface GraphEdge {
  source_concept: string;
  target_concept: string;
}

interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  total_concepts: number;
  total_edges: number;
  topological_order: string[];
}

interface RoadmapResponse {
  session_id: string;
  graph: GraphData | null;
  roadmap: RoadmapStep[];
}

/* ---------- difficulty badge ---------- */

const difficultyConfig = {
  beginner: { color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", label: "Beginner" },
  intermediate: { color: "bg-amber-500/15 text-amber-400 border-amber-500/30", label: "Intermediate" },
  advanced: { color: "bg-rose-500/15 text-rose-400 border-rose-500/30", label: "Advanced" },
};

/* ---------- component ---------- */

export default function RoadmapPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.sessionId as string;
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Try to fetch existing roadmap first
  const {
    data: roadmapData,
    isLoading,
    refetch,
  } = useQuery<RoadmapResponse>({
    queryKey: ["roadmap", sessionId],
    queryFn: () => getRoadmap(sessionId),
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Auto-generate if no roadmap exists
  useEffect(() => {
    if (!isLoading && !roadmapData && !isGenerating && !genError) {
      handleGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, roadmapData]);

  async function handleGenerate() {
    setIsGenerating(true);
    setGenError(null);
    try {
      await generateRoadmap(sessionId);
      await refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to generate roadmap";
      setGenError(msg);
    } finally {
      setIsGenerating(false);
    }
  }

  const steps = roadmapData?.roadmap || [];
  const graph = roadmapData?.graph;

  const totalMinutes = steps.reduce((sum, s) => sum + (s.estimated_minutes || 0), 0);
  const totalHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  /* ---------- loading / generating state ---------- */

  if (isLoading || isGenerating) {
    return (
      <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center">
        <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-purple-950/20 pointer-events-none" />
        <div className="relative text-center space-y-6 max-w-md mx-auto px-6">
          <div className="flex justify-center">
            <div className="w-20 h-20 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center animate-pulse">
              <Sparkles className="w-10 h-10 text-indigo-400 animate-spin" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold mb-2">Generating Your Roadmap</h1>
            <p className="text-gray-400">
              Analyzing concepts, building prerequisite graph, and sequencing your learning path…
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            This may take up to 2 minutes
          </div>
        </div>
      </main>
    );
  }

  /* ---------- error state ---------- */

  if (genError) {
    return (
      <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center">
        <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-purple-950/20 pointer-events-none" />
        <div className="relative text-center space-y-6 max-w-md mx-auto px-6">
          <div className="flex justify-center">
            <div className="w-20 h-20 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
              <AlertCircle className="w-10 h-10 text-rose-400" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold mb-2">Generation Failed</h1>
            <p className="text-gray-400 text-sm">{genError}</p>
          </div>
          <button
            onClick={handleGenerate}
            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-medium transition-colors"
          >
            Try Again
          </button>
        </div>
      </main>
    );
  }

  /* ---------- roadmap view ---------- */

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white">
      <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-purple-950/20 pointer-events-none" />

      <div className="relative max-w-4xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="mb-10">
          <button
            onClick={() => router.push("/")}
            className="inline-flex items-center gap-2 text-gray-500 hover:text-gray-300 text-sm mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Upload
          </button>

          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-3xl font-bold mb-2">
                <span className="text-white">Your Learning </span>
                <span className="text-indigo-400">Roadmap</span>
              </h1>
              <p className="text-gray-400">
                {steps.length} concepts sequenced by prerequisite order
              </p>
            </div>

            {/* Stats pills */}
            <div className="flex gap-3 flex-wrap">
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 rounded-xl text-sm">
                <BookOpen className="w-4 h-4 text-indigo-400" />
                <span className="text-gray-300">{steps.length} steps</span>
              </div>
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 rounded-xl text-sm">
                <Clock className="w-4 h-4 text-indigo-400" />
                <span className="text-gray-300">
                  {totalHours > 0 ? `${totalHours}h ` : ""}{remainingMinutes}m
                </span>
              </div>
              {graph && (
                <div className="flex items-center gap-2 bg-white/5 border border-white/10 px-4 py-2 rounded-xl text-sm">
                  <BarChart3 className="w-4 h-4 text-indigo-400" />
                  <span className="text-gray-300">{graph.total_edges} dependencies</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <Target className="w-4 h-4 text-indigo-400" />
            <span className="text-sm text-gray-400">Learning Progress</span>
          </div>
          <div className="h-2 bg-white/5 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-700"
              style={{ width: "0%" }}
            />
          </div>
        </div>

        {/* Concept Graph */}
        {graph && graph.nodes && graph.nodes.length > 0 && (
          <div className="mb-10">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-400" />
              Prerequisite Graph
            </h2>
            <ConceptGraph graphData={graph} />
          </div>
        )}

        {/* Roadmap Steps */}
        <div className="space-y-4">
          {steps.map((step, idx) => {
            const isExpanded = expandedStep === idx;
            const diff = difficultyConfig[step.difficulty] || difficultyConfig.beginner;
            const isLast = idx === steps.length - 1;

            return (
              <div key={idx} className="relative">
                {/* Connector line */}
                {!isLast && (
                  <div className="absolute left-8 top-full w-0.5 h-4 bg-gradient-to-b from-indigo-500/40 to-transparent z-10" />
                )}

                <div
                  className={`
                    bg-white/[0.03] border rounded-2xl transition-all duration-300 cursor-pointer
                    hover:bg-white/[0.05] hover:border-indigo-500/30
                    ${isExpanded ? "border-indigo-500/40 bg-white/[0.05]" : "border-white/10"}
                  `}
                  onClick={() => setExpandedStep(isExpanded ? null : idx)}
                >
                  {/* Card header */}
                  <div className="flex items-center gap-4 p-5">
                    {/* Step number */}
                    <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                      <span className="text-indigo-400 font-bold text-lg">{step.step || idx + 1}</span>
                    </div>

                    {/* Title + meta */}
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-semibold text-white truncate">{step.concept}</h3>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        <span className={`text-xs px-2 py-0.5 rounded-full border ${diff.color}`}>
                          {diff.label}
                        </span>
                        {step.estimated_minutes > 0 && (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {step.estimated_minutes} min
                          </span>
                        )}
                        <span className="text-xs text-gray-600 font-mono truncate max-w-[200px]">
                          {step.pointer}
                        </span>
                      </div>
                    </div>

                    {/* Expand icon */}
                    <div className="flex-shrink-0 text-gray-500">
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </div>

                  {/* Expanded content */}
                  {isExpanded && (
                    <div className="px-5 pb-5 pt-0 border-t border-white/5 mt-0">
                      <div className="pt-4 space-y-4">
                        {/* Summary */}
                        <div className="prose prose-invert prose-sm max-w-none text-gray-300">
                          <ReactMarkdown>{step.summary}</ReactMarkdown>
                        </div>

                        {/* Dependencies */}
                        <div className="flex flex-wrap gap-4">
                          {step.requires && step.requires.length > 0 && (
                            <div>
                              <p className="text-xs text-gray-500 mb-1.5 uppercase tracking-wider">Requires</p>
                              <div className="flex flex-wrap gap-1.5">
                                {step.requires.map((r) => (
                                  <span
                                    key={r}
                                    className="text-xs px-2.5 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-full"
                                  >
                                    {r}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {step.prerequisite_for && step.prerequisite_for.length > 0 && (
                            <div>
                              <p className="text-xs text-gray-500 mb-1.5 uppercase tracking-wider">Unlocks</p>
                              <div className="flex flex-wrap gap-1.5">
                                {step.prerequisite_for.map((p) => (
                                  <span
                                    key={p}
                                    className="text-xs px-2.5 py-1 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-full flex items-center gap-1"
                                  >
                                    <ArrowRight className="w-3 h-3" /> {p}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Source */}
                        <div className="flex items-center gap-2 text-xs text-gray-600 pt-2 border-t border-white/5">
                          <BookOpen className="w-3 h-3" />
                          Source: <span className="font-mono text-gray-500">{step.pointer}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Empty state */}
        {steps.length === 0 && !isGenerating && (
          <div className="text-center py-20">
            <p className="text-gray-500 mb-4">No roadmap steps found.</p>
            <button
              onClick={handleGenerate}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-medium transition-colors"
            >
              Generate Roadmap
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="mt-12 text-center text-xs text-gray-600">
          <p>
            Powered by <span className="text-indigo-400">VaultFlow.ai</span> — Pointers are machine-generated, never hallucinated
          </p>
        </div>
      </div>

      {/* Q&A Chat Panel */}
      <ChatPanel sessionId={sessionId} />
    </main>
  );
}
