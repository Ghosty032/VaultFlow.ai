"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import DropZone from "@/components/DropZone";
import ExamplePath from "@/components/ExamplePath";
import LinkInput from "@/components/LinkInput";
import ItemQueue from "@/components/ItemQueue";
import { useUploadStore } from "@/lib/store";
import { uploadFiles, uploadLinks, uploadDriveFile } from "@/lib/api";
import { GOOGLE_CLIENT_ID } from "@/lib/google";
import { useGooglePicker } from "@/hooks/useGooglePicker";

const DRIVE_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_API_KEY || "";
const driveConfigured = !!(DRIVE_API_KEY && GOOGLE_CLIENT_ID);

export default function UploadPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { items, sessionId, setSessionId, updateItemStatus, addDriveFile } = useUploadStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { isLoaded, openPicker } = useGooglePicker({
    apiKey: DRIVE_API_KEY,
    clientId: GOOGLE_CLIENT_ID,
    onSelect: (files, token) => {
      files.forEach((file) => addDriveFile(file.id, token, file.name));
    },
  });

  const fileItems = items.filter((i) => i.type === "file" && i.status === "pending");
  const linkItems = items.filter(
    (i) => (i.type === "youtube" || i.type === "webpage") && i.status === "pending"
  );
  const driveItems = items.filter((i) => i.type === "google_drive" && i.status === "pending");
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
      const axiosErr = err as { response?: { data?: { detail?: string } } };
      setError(axiosErr?.response?.data?.detail || "The upload didn't go through. Check your connection and try again.");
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
    <main className="mx-auto grid max-w-6xl gap-x-16 gap-y-12 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:py-20">
      <div>
        <h1 className="font-display text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
          Find out what to learn first
        </h1>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-dust">
          Add your notes, slides and videos. VaultFlow works out which ideas build on which, and puts them in
          order.
        </p>
      </div>

      <div className="space-y-6 lg:row-span-2">
        <DropZone />
        <LinkInput />

        {driveConfigured ? (
          <button
            type="button"
            onClick={openPicker}
            disabled={!isLoaded || isSubmitting}
            className="btn-quiet w-full"
          >
            Choose from Google Drive
          </button>
        ) : (
          <p className="text-sm text-dust">Google Drive import isn&apos;t set up yet.</p>
        )}

        <ItemQueue />

        {error && (
          <p role="alert" className="rounded-lg border border-fault/50 px-4 py-3 text-fault">
            {error}
          </p>
        )}

        {items.length > 0 && (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || !hasPendingItems}
            className="btn-primary w-full py-4 text-lg"
          >
            {isSubmitting && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            {isSubmitting ? "Uploading" : sessionId ? "Add to my roadmap" : "Build my roadmap"}
          </button>
        )}
      </div>

      <ExamplePath />
    </main>
  );
}
