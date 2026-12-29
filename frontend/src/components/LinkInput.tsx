"use client";

import { useState, type FormEvent } from "react";
import { useUploadStore } from "@/lib/store";

/** Accept addresses typed without https:// */
function toWebAddress(text: string): string | null {
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

export default function LinkInput() {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { addLink, getRemainingSlots } = useUploadStore();
  const isFull = getRemainingSlots() <= 0;

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    const address = toWebAddress(url.trim());
    if (!address) {
      setError("That isn't a web address. Try copying it from your browser's address bar.");
      return;
    }
    addLink(address);
    setUrl("");
    setError(null);
  };

  return (
    <form onSubmit={handleAdd} noValidate>
      <label htmlFor="link" className="font-bold">
        Add a YouTube video or web page
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="link"
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(null);
          }}
          placeholder="Paste a link"
          disabled={isFull}
          aria-invalid={!!error}
          aria-describedby={error ? "link-error" : undefined}
          className="min-w-0 flex-1 rounded-lg border border-rule bg-board-deep px-4 py-2.5 placeholder:text-dust focus:border-dust disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button type="submit" disabled={!url.trim() || isFull} className="btn-quiet">
          Add link
        </button>
      </div>
      {error && (
        <p id="link-error" role="alert" className="mt-2 text-sm text-fault">
          {error}
        </p>
      )}
    </form>
  );
}
