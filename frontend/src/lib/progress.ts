/**
 * What has been learned in a roadmap. Kept in this browser until the API can store it.
 */
import { useEffect, useState } from "react";

export interface Progress {
  /** Names of the learned concepts */
  learned: string[];
  /** Best quick check result per concept */
  scores: Record<string, { right: number; total: number }>;
  /** When the last step was learned */
  finishedAt: string | null;
}

const EMPTY: Progress = { learned: [], scores: {}, finishedAt: null };
const storageKey = (sessionId: string) => `vaultflow_learned_${sessionId}`;

export function readProgress(sessionId: string): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(sessionId)) ?? "null");
    // The first version saved only the list of concepts
    return Array.isArray(saved) ? { ...EMPTY, learned: saved } : { ...EMPTY, ...saved };
  } catch {
    return EMPTY;
  }
}

export function useProgress(sessionId: string, concepts: string[]) {
  const [progress, setProgress] = useState<Progress>(EMPTY);

  useEffect(() => setProgress(readProgress(sessionId)), [sessionId]);

  const save = (next: Progress) => {
    setProgress(next);
    try {
      localStorage.setItem(storageKey(sessionId), JSON.stringify(next));
    } catch {
      // Storage is full or blocked: progress still works until the page closes
    }
  };

  const setLearned = (concept: string, isLearned: boolean, score?: { right: number; total: number }) => {
    const others = progress.learned.filter((c) => c !== concept);
    const learned = isLearned ? [...others, concept] : others;
    const best = progress.scores[concept];
    const isBest = score && (!best || score.right / score.total >= best.right / best.total);
    save({
      learned,
      scores: isBest ? { ...progress.scores, [concept]: score } : progress.scores,
      finishedAt: concepts.every((c) => learned.includes(c)) ? (progress.finishedAt ?? new Date().toISOString()) : null,
    });
  };

  return { progress, setLearned };
}
