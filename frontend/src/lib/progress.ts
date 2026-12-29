/**
 * What has been learned in a roadmap. Saved to the account when signed in,
 * and in this browser otherwise.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { getProgress, saveProgress, type SavedStep, type Score } from "@/lib/api";

export interface Progress {
  /** Names of the learned concepts */
  learned: string[];
  /** Best quick check result per concept */
  scores: Record<string, Score>;
  /** When the last step was learned */
  finishedAt: string | null;
}

interface StepChange {
  concept: string;
  isLearned: boolean;
  score?: Score;
}

const EMPTY: Progress = { learned: [], scores: {}, finishedAt: null };
const storageKey = (sessionId: string) => `vaultflow_learned_${sessionId}`;

function readBrowser(sessionId: string): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(sessionId)) ?? "null");
    // The first version saved only the list of concepts
    return Array.isArray(saved) ? { ...EMPTY, learned: saved } : { ...EMPTY, ...saved };
  } catch {
    return EMPTY;
  }
}

function writeBrowser(sessionId: string, progress: Progress) {
  try {
    localStorage.setItem(storageKey(sessionId), JSON.stringify(progress));
  } catch {
    // Storage is full or blocked: progress still works until the page closes
  }
}

function applyChange(progress: Progress, { concept, isLearned, score }: StepChange, concepts: string[]): Progress {
  const others = progress.learned.filter((c) => c !== concept);
  const learned = isLearned ? [...others, concept] : others;
  const best = progress.scores[concept];
  const isBest = score && (!best || score.right / score.total >= best.right / best.total);
  return {
    learned,
    scores: isBest ? { ...progress.scores, [concept]: score } : progress.scores,
    finishedAt: concepts.every((c) => learned.includes(c)) ? (progress.finishedAt ?? new Date().toISOString()) : null,
  };
}

function fromAccount(steps: SavedStep[], concepts: string[]): Progress {
  const dates = new Map(steps.flatMap((s) => (s.learned_at ? [[s.concept, Date.parse(s.learned_at)]] : [])));
  return {
    learned: Array.from(dates.keys()),
    scores: Object.fromEntries(steps.flatMap((s) => (s.score ? [[s.concept, s.score]] : []))),
    finishedAt: concepts.every((c) => dates.has(c))
      ? new Date(Math.max(...concepts.map((c) => dates.get(c)!))).toISOString()
      : null,
  };
}

/** Load progress from the account, first moving over anything learned here before signing in */
async function loadFromAccount(sessionId: string): Promise<SavedStep[]> {
  const { learned, scores, finishedAt } = readBrowser(sessionId);
  if (learned.length === 0) return getProgress(sessionId);

  const learned_at = finishedAt ?? new Date().toISOString();
  const steps = await saveProgress(
    sessionId,
    learned.map((concept) => ({ concept, learned_at, score: scores[concept] ?? null }))
  );
  localStorage.removeItem(storageKey(sessionId));
  return steps;
}

/** Pass no concepts until the roadmap has loaded */
export function useProgress(sessionId: string, concepts: string[]) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [inBrowser, setInBrowser] = useState<Progress>(EMPTY);

  useEffect(() => setInBrowser(readBrowser(sessionId)), [sessionId, user?.id]);

  const queryKey = ["progress", sessionId, user?.id];
  const {
    data: inAccount,
    isLoading,
    isError: loadFailed,
  } = useQuery({
    queryKey,
    queryFn: async () => fromAccount(await loadFromAccount(sessionId), concepts),
    enabled: !!user && concepts.length > 0,
    retry: 1,
    refetchOnWindowFocus: true, // pick up steps learned on another device
  });

  const { mutate, isError: saveFailed } = useMutation({
    mutationKey: queryKey,
    scope: { id: queryKey.join() }, // one at a time, in order
    networkMode: "always", // fail when offline, rather than wait without saying so
    retry: 2,
    mutationFn: ({ concept, isLearned, score }: StepChange) =>
      saveProgress(sessionId, [
        { concept, learned_at: isLearned ? new Date().toISOString() : null, score: score ?? null },
      ]),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData<Progress>(queryKey);
      queryClient.setQueryData(queryKey, applyChange(before ?? EMPTY, change, concepts));
      return before;
    },
    onSuccess: (steps) => {
      // A later change may still be on its way, and is already on screen
      if (queryClient.isMutating({ mutationKey: queryKey }) === 1) {
        queryClient.setQueryData(queryKey, fromAccount(steps, concepts));
      }
    },
    onError: (_error, _change, before) => {
      queryClient.setQueryData(queryKey, before ?? EMPTY);
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const setLearned = (concept: string, isLearned: boolean, score?: Score) => {
    const change = { concept, isLearned, score };
    if (user) {
      mutate(change);
      return;
    }
    const next = applyChange(inBrowser, change, concepts);
    setInBrowser(next);
    writeBrowser(sessionId, next);
  };

  return { progress: user ? (inAccount ?? EMPTY) : inBrowser, isLoading, loadFailed, saveFailed, setLearned };
}
