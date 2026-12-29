/**
 * Which steps have been learned. Kept in this browser until the API can store it.
 */
import { useEffect, useState } from "react";

const storageKey = (sessionId: string) => `vaultflow_learned_${sessionId}`;

export function readLearned(sessionId: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(sessionId)) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function useLearned(sessionId: string) {
  const [learned, setLearned] = useState<string[]>([]);

  useEffect(() => setLearned(readLearned(sessionId)), [sessionId]);

  const toggleLearned = (concept: string) => {
    const next = learned.includes(concept)
      ? learned.filter((c) => c !== concept)
      : [...learned, concept];
    setLearned(next);
    try {
      localStorage.setItem(storageKey(sessionId), JSON.stringify(next));
    } catch {
      // Storage is full or blocked: progress still works until the page closes
    }
  };

  return { learned, toggleLearned };
}
