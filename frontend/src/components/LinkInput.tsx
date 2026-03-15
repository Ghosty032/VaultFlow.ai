"use client";

import { useState, type KeyboardEvent } from "react";
import { Link2, Youtube, Globe, Plus } from "lucide-react";
import { useUploadStore } from "@/lib/store";

export default function LinkInput() {
  const [url, setUrl] = useState("");
  const { addLink, getRemainingSlots } = useUploadStore();
  const remaining = getRemainingSlots();

  const handleAdd = () => {
    const trimmed = url.trim();
    if (!trimmed) return;

    // Basic URL validation
    try {
      new URL(trimmed);
    } catch {
      return; // silently ignore invalid URLs
    }

    addLink(trimmed);
    setUrl("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAdd();
    }
  };

  const isYouTube = url.includes("youtube.com") || url.includes("youtu.be");

  return (
    <div className="space-y-3">
      <label className="text-sm font-medium text-gray-300 flex items-center gap-2">
        <Link2 className="w-4 h-4" />
        Paste YouTube or web page links
      </label>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
            {isYouTube ? (
              <Youtube className="w-4 h-4 text-red-400" />
            ) : url.trim() ? (
              <Globe className="w-4 h-4 text-blue-400" />
            ) : (
              <Link2 className="w-4 h-4" />
            )}
          </div>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="https://youtube.com/watch?v=... or any web URL"
            disabled={remaining <= 0}
            className="
              w-full pl-10 pr-4 py-3 rounded-xl
              bg-white/5 border border-white/10
              text-white placeholder:text-gray-500
              focus:outline-none focus:border-indigo-400/50 focus:bg-white/[0.07]
              transition-all duration-200
              disabled:opacity-40 disabled:cursor-not-allowed
            "
          />
        </div>

        <button
          type="button"
          onClick={handleAdd}
          disabled={!url.trim() || remaining <= 0}
          className="
            px-4 py-3 rounded-xl
            bg-indigo-600 hover:bg-indigo-500
            disabled:bg-gray-700 disabled:cursor-not-allowed
            text-white font-medium
            transition-colors duration-200
            flex items-center gap-1.5
          "
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </div>
    </div>
  );
}
