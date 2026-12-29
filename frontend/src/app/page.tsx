"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, ArrowRight, Loader2, Zap } from "lucide-react";
import DropZone from "@/components/DropZone";
import LinkInput from "@/components/LinkInput";
import ItemQueue from "@/components/ItemQueue";
import { useUploadStore } from "@/lib/store";
import { uploadFiles, uploadLinks, uploadDriveFile } from "@/lib/api";
import { useGooglePicker } from "@/hooks/useGooglePicker";

export default function UploadPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { items, sessionId, setSessionId, updateItemStatus, addDriveFile } = useUploadStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { isLoaded, openPicker } = useGooglePicker({
    apiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY || "",
    clientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "",
    onSelect: (files, token) => {
      files.forEach((file) => addDriveFile(file.id, token, file.name));
    },
  });

  const fileItems = items.filter((i) => i.type === "file" && i.status === "pending");
  const linkItems = items.filter(
    (i) => (i.type === "youtube" || i.type === "webpage") && i.status === "pending"
  );
  const driveItems = items.filter((i) => i.type === "google_drive" && i.status === "pending");
  const hasItems = items.length > 0;
  const hasPendingItems = fileItems.length > 0 || linkItems.length > 0 || driveItems.length > 0;

  const handleSubmit = async () => {
    if (!hasPendingItems) return;
    setIsSubmitting(true);
    setError(null);

    try {
      let sid = sessionId;

      // Upload files if any
      if (fileItems.length > 0) {
        const files = fileItems
          .map((i) => i.file)
          .filter((f): f is File => f !== undefined);

        // Mark as uploading
        fileItems.forEach((i) => updateItemStatus(i.id, "uploading"));

        const result = await uploadFiles(files, sid || undefined);
        sid = result.session_id;
        setSessionId(sid);

        // Mark as processing (backend background tasks start)
        fileItems.forEach((i) => updateItemStatus(i.id, "processing"));
      }

      // Upload links if any
      if (linkItems.length > 0) {
        const urls = linkItems.map((i) => i.url).filter((u): u is string => u !== undefined);

        linkItems.forEach((i) => updateItemStatus(i.id, "uploading"));

        const result = await uploadLinks(urls, sid || undefined);
        sid = result.session_id;
        setSessionId(sid);

        linkItems.forEach((i) => updateItemStatus(i.id, "processing"));
      }

      // Upload Drive files if any
      if (driveItems.length > 0) {
        for (const item of driveItems) {
          if (!item.fileId || !item.accessToken) continue;
          updateItemStatus(item.id, "uploading");
          const result = await uploadDriveFile(
            item.fileId,
            item.accessToken,
            item.name,
            sid || undefined
          );
          sid = result.session_id;
          setSessionId(sid);
          updateItemStatus(item.id, "processing");
        }
      }

      // Navigate to the processing/loading screen
      if (sid) {
        // The new files may have joined an earlier upload whose results are cached
        queryClient.removeQueries({ queryKey: ["session", sid] });
        queryClient.removeQueries({ queryKey: ["roadmap", sid] });
        router.push(`/processing/${sid}`);
      }
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { detail?: string } }; message?: string };
      setError(axiosErr?.response?.data?.detail || axiosErr?.message || "Upload failed");
      // Retry only what didn't get through; the rest is already on the server
      useUploadStore
        .getState()
        .items.filter((i) => i.status === "uploading")
        .forEach((i) => updateItemStatus(i.id, "pending"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white">
      {/* Subtle background gradient */}
      <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-purple-950/20 pointer-events-none" />

      <div className="relative max-w-2xl mx-auto px-6 py-16">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 mb-6">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-xs font-medium text-indigo-300">AI-Powered Learning</span>
          </div>

          <h1 className="text-4xl sm:text-5xl font-bold mb-4">
            <span className="bg-gradient-to-r from-white via-white to-gray-400 bg-clip-text text-transparent">
              VaultFlow
            </span>
            <span className="bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
              .ai
            </span>
          </h1>

          <p className="text-gray-400 text-lg max-w-md mx-auto">
            Upload your study materials and get a structured learning roadmap in minutes.
          </p>
        </div>

        {/* Upload sections */}
        <div className="space-y-6">
          {/* Drag & Drop */}
          <DropZone />

          {/* Link Input */}
          <LinkInput />

          {/* Google Drive */}
          <button
            type="button"
            onClick={openPicker}
            disabled={!isLoaded || isSubmitting}
            className="
              w-full flex items-center gap-3 px-5 py-3.5 rounded-xl
              bg-[#4285F4]/10 border border-[#4285F4]/20
              text-[#4285F4] hover:bg-[#4285F4]/20
              transition-all
              disabled:opacity-50 disabled:cursor-not-allowed
            "
          >
            <Zap className="w-5 h-5" />
            <span className="text-sm font-medium">Import from Google Drive</span>
            {isLoaded ? (
              <span className="ml-auto text-[10px] uppercase tracking-wider font-bold opacity-60">Connected</span>
            ) : (
              <Loader2 className="ml-auto w-4 h-4 animate-spin opacity-40" />
            )}
          </button>

          {/* Queue */}
          <ItemQueue />

          {/* Error */}
          {error && (
            <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-sm text-red-300">
              {error}
            </div>
          )}

          {/* Submit button */}
          {hasItems && (
            <button
              onClick={handleSubmit}
              disabled={isSubmitting || !hasPendingItems}
              className="
                w-full flex items-center justify-center gap-2
                px-6 py-4 rounded-xl font-semibold text-base
                bg-gradient-to-r from-indigo-600 to-purple-600
                hover:from-indigo-500 hover:to-purple-500
                disabled:from-gray-700 disabled:to-gray-700 disabled:cursor-not-allowed
                text-white
                transition-all duration-300
                shadow-lg shadow-indigo-500/20
                hover:shadow-indigo-500/30
              "
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  Generate Learning Roadmap
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          )}
        </div>

        {/* Footer hint */}
        <p className="text-center text-xs text-gray-600 mt-10">
          Supports PDF, DOCX, PPTX, VTT, SRT, Markdown, YouTube links, and web articles.
        </p>
      </div>
    </main>
  );
}
