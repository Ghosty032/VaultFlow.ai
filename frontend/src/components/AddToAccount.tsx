"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { claimRoadmap, isNoAccess } from "@/lib/api";
import { removeUnclaimed } from "@/lib/unclaimed";

interface AddToAccountProps {
  sessionId: string;
  token: string;
  /** What the button adds, for screen readers when there are several */
  title?: string;
  onAdded: () => void;
}

/** Adds a roadmap made in this browser without signing in to the signed-in user's account */
export default function AddToAccount({ sessionId, token, title, onAdded }: AddToAccountProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setIsAdding(true);
    setError(null);
    try {
      await claimRoadmap(sessionId, token);
      removeUnclaimed(sessionId);
      onAdded();
    } catch (err) {
      if (isNoAccess(err)) removeUnclaimed(sessionId); // the key will never work, so stop offering it
      setError(
        isNoAccess(err)
          ? "This roadmap can't be added. It may already be in another account."
          : "It wasn't added. Check your connection, then try again."
      );
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className="flex-shrink-0">
      <button
        type="button"
        onClick={add}
        disabled={isAdding}
        aria-label={title && `Add ${title} to my account`}
        className="btn-quiet"
      >
        {isAdding && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Add to my account
      </button>
      {error && (
        <p role="alert" className="mt-2 max-w-xs text-sm text-fault">
          {error}
        </p>
      )}
    </div>
  );
}
