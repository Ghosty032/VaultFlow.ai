"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import AddToAccount from "@/components/AddToAccount";
import ArcRail from "@/components/ArcRail";
import ChatPanel from "@/components/ChatPanel";
import FinishSummary from "@/components/FinishSummary";
import NoAccess from "@/components/NoAccess";
import StepPath from "@/components/StepPath";
import { useAuth } from "@/context/AuthContext";
import { generateRoadmap, getRoadmap, isNoAccess } from "@/lib/api";
import { useProgress } from "@/lib/progress";
import { formatMinutes, getRoadmapTitle, getStepLinks, type RoadmapResponse } from "@/lib/roadmap";
import { signInHref } from "@/lib/signIn";
import { nameUnclaimed, readUnclaimed } from "@/lib/unclaimed";

const WAITING_LINKS = [
  { from: 0, to: 1 },
  { from: 0, to: 2 },
  { from: 1, to: 3 },
  { from: 2, to: 3 },
];

function Building() {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-8 px-4 py-16 text-center sm:py-24">
      <div className="relative h-[184px] w-[120px]">
        <ArcRail ys={[20, 68, 116, 164]} links={WAITING_LINKS} width={120} height={184} motion="loop" />
      </div>
      <div role="status">
        <h1 className="font-display text-3xl font-bold">Building your roadmap</h1>
        <p className="mt-3 text-lg leading-relaxed text-dust">
          Finding the main ideas and working out which ones build on which. This usually takes about a minute,
          and it carries on if you refresh.
        </p>
      </div>
    </main>
  );
}

export default function RoadmapPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { user, loading: authLoading, expired } = useAuth();
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [draft, setDraft] = useState<{ text: string } | null>(null);

  // Try to fetch existing roadmap first
  const {
    data: roadmapData,
    isPending,
    error,
    refetch,
  } = useQuery<RoadmapResponse>({
    queryKey: ["roadmap", sessionId, user?.id],
    queryFn: () => getRoadmap(sessionId),
    enabled: !authLoading,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Auto-generate if no roadmap exists
  useEffect(() => {
    if (!isPending && !roadmapData && !isNoAccess(error) && !isGenerating && !genError) {
      handleGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, roadmapData, error]);

  async function handleGenerate() {
    setIsGenerating(true);
    setGenError(null);
    try {
      await generateRoadmap(sessionId);
      await refetch();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setGenError(typeof detail === "string" ? detail : "The server didn't respond.");
    } finally {
      setIsGenerating(false);
    }
  }

  const steps = useMemo(() => roadmapData?.roadmap ?? [], [roadmapData]);
  const links = useMemo(() => getStepLinks(steps, roadmapData?.graph?.edges), [steps, roadmapData]);
  const concepts = useMemo(() => steps.map((s) => s.concept), [steps]);
  const {
    progress,
    isLoading: isLoadingProgress,
    loadFailed,
    saveFailed,
    setLearned,
  } = useProgress(sessionId, concepts);
  const { learned } = progress;

  // Set if this roadmap was made in this browser and isn't in an account yet
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [isAdded, setIsAdded] = useState(false);
  useEffect(() => {
    if (steps.length === 0) return;
    nameUnclaimed(sessionId, getRoadmapTitle(steps));
    setClaimToken(readUnclaimed()[sessionId]?.token ?? null);
  }, [sessionId, steps]);

  if (isNoAccess(error)) return <NoAccess />;

  if (genError) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 sm:py-24">
        <h1 className="font-display text-3xl font-bold">Your roadmap couldn&apos;t be built</h1>
        <p className="mt-3 break-words text-lg text-fault">{genError}</p>
        <p className="mt-3 text-lg text-dust">Your materials are still saved, so you can try again.</p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <button type="button" onClick={handleGenerate} className="btn-primary">
            Try again
          </button>
          <Link href="/" className="link">
            Add different materials
          </Link>
        </div>
      </main>
    );
  }

  if (isPending || isGenerating || steps.length === 0 || isLoadingProgress) return <Building />;

  const learnedCount = steps.filter((s) => learned.includes(s.concept)).length;
  const minutesLeft = steps
    .filter((s) => !learned.includes(s.concept))
    .reduce((sum, s) => sum + (s.estimated_minutes || 0), 0);

  const suggestions = [`Explain ${steps[0].concept} in simple terms.`];
  if (links.length > 0) {
    const { from, to } = links[links.length - 1];
    suggestions.push(`Why do I need ${steps[from].concept} for ${steps[to].concept}?`);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-28 pt-10 sm:px-6 sm:pt-14">
      <h1 className="max-w-2xl break-words font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
        {getRoadmapTitle(steps)}
      </h1>

      {learnedCount === steps.length ? (
        <FinishSummary steps={steps} links={links} progress={progress} />
      ) : (
        <div className="mt-6 max-w-2xl">
          <div
            role="progressbar"
            aria-label="Steps learned"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={learnedCount}
            className="h-2 overflow-hidden rounded-full bg-board-deep"
          >
            <div
              className="h-full rounded-full bg-mark transition-[width] duration-500"
              style={{ width: `${(learnedCount / steps.length) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-dust">
            {learnedCount} of {steps.length} steps learned
            {minutesLeft > 0 && `, about ${formatMinutes(minutesLeft)} to go`}
          </p>
        </div>
      )}

      {claimToken && (
        <div className="mt-6 flex max-w-2xl flex-col gap-3 rounded-lg border border-rule px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          {!user ? (
            <>
              <p className="text-dust">
                Sign in to keep this roadmap, make it private and pick up where you left off on any device.
              </p>
              <Link href={signInHref(`/roadmap/${sessionId}`)} className="btn-quiet flex-shrink-0 self-start sm:self-auto">
                Sign in
              </Link>
            </>
          ) : isAdded ? (
            <p role="status">Added to My roadmaps. Only you can open it now.</p>
          ) : (
            <>
              <p className="text-dust">
                Anyone with the link can open this roadmap. Add it to your account to make it private and find it on
                your other devices.
              </p>
              <AddToAccount sessionId={sessionId} token={claimToken} onAdded={() => setIsAdded(true)} />
            </>
          )}
        </div>
      )}

      <p className="mb-3 mt-10 text-sm text-dust">
        Arcs show what the open step <span className="font-bold text-needs">builds on</span> and what it{" "}
        <span className="font-bold text-opens">leads to</span>.
      </p>
      <StepPath
        sessionId={sessionId}
        steps={steps}
        links={links}
        learned={learned}
        onSetLearned={(concept, isLearned, score) => {
          setLearned(concept, isLearned, score);
          const isFinished = isLearned && concepts.every((c) => c === concept || learned.includes(c));
          if (isFinished) window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onAsk={(question) => {
          setDraft({ text: question });
          setIsChatOpen(true);
        }}
      />

      {(expired || saveFailed || loadFailed) && (
        <p
          role="alert"
          className="fixed bottom-4 left-4 right-20 z-40 rounded-lg border border-fault/50 bg-board-deep px-4 py-3 text-fault sm:bottom-6 sm:left-6 sm:right-auto sm:max-w-md"
        >
          {expired ? (
            <>
              Your sign-in ran out.{" "}
              <Link href={signInHref(`/roadmap/${sessionId}`)} className="link">
                Sign in again
              </Link>{" "}
              to see and save your progress.
            </>
          ) : saveFailed ? (
            "That change wasn't saved. Check your connection, then try again."
          ) : (
            "Your saved progress couldn't be loaded. Refresh the page to try again."
          )}
        </p>
      )}

      <ChatPanel
        sessionId={sessionId}
        isOpen={isChatOpen}
        onOpenChange={setIsChatOpen}
        draft={draft}
        suggestions={suggestions}
      />
    </main>
  );
}
