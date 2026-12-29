/**
 * Roadmaps made in this browser without signing in, with the key that adds each one to an account.
 */
const STORAGE_KEY = "vaultflow_unclaimed";

export interface Unclaimed {
  token: string;
  /** Set once the roadmap has been built and opened */
  title?: string;
}

export function readUnclaimed(): Record<string, Unclaimed> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") ?? {};
  } catch {
    return {};
  }
}

function write(all: Record<string, Unclaimed>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Storage is full or blocked: the roadmap still works from its link
  }
}

export const addUnclaimed = (sessionId: string, token: string) =>
  write({ ...readUnclaimed(), [sessionId]: { token } });

/** Name a roadmap made here. Does nothing for any other. */
export function nameUnclaimed(sessionId: string, title: string) {
  const all = readUnclaimed();
  if (all[sessionId]) write({ ...all, [sessionId]: { ...all[sessionId], title } });
}

export function removeUnclaimed(sessionId: string) {
  const all = readUnclaimed();
  delete all[sessionId];
  write(all);
}
