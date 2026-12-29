"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import AddToAccount from "@/components/AddToAccount";
import { useAuth } from "@/context/AuthContext";
import { getHistory, type RoadmapHistoryItem } from "@/lib/api";
import { getRoadmapTitle } from "@/lib/roadmap";
import { signInHref } from "@/lib/signIn";
import { useUploadStore } from "@/lib/store";
import { readUnclaimed } from "@/lib/unclaimed";

/** Rebuilding a roadmap saves another copy, and they all open the same page: keep the newest */
const newestPerSession = (history: RoadmapHistoryItem[]) =>
  history.filter((item, i) => history.findIndex((h) => h.session_id === item.session_id) === i);

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const clearUploads = useUploadStore((s) => s.clearAll);
  const [history, setHistory] = useState<RoadmapHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [unclaimed, setUnclaimed] = useState<{ sessionId: string; token: string; title: string }[]>([]);

  const loadHistory = () =>
    getHistory()
      .then((items) => setHistory(newestPerSession(items)))
      .catch(() => setFailed(true));

  const loadUnclaimed = () =>
    setUnclaimed(
      Object.entries(readUnclaimed()).flatMap(([sessionId, { token, title }]) =>
        title ? [{ sessionId, token, title }] : []
      )
    );

  useEffect(() => {
    // Don't show one person's list to the next
    setHistory(null);
    setFailed(false);
    if (!user) return;
    loadHistory();
    loadUnclaimed();
  }, [user]);

  if (authLoading || (user && !history && !failed)) {
    return (
      <main className="flex justify-center py-32">
        <Loader2 className="h-8 w-8 animate-spin text-dust" aria-label="Loading" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">My roadmaps</h1>
        {user && (
          <Link href="/" onClick={clearUploads} className="btn-primary">
            New roadmap
          </Link>
        )}
      </div>

      {!user ? (
        <>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-dust">
            Sign in to see the roadmaps you&apos;ve made, on any device.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <Link href={signInHref("/dashboard")} className="btn-primary">
              Sign in
            </Link>
            <Link href="/" className="link">
              Make one without signing in
            </Link>
          </div>
        </>
      ) : failed ? (
        <p role="alert" className="mt-6 text-lg text-fault">
          Your roadmaps couldn&apos;t be loaded. Refresh the page to try again.
        </p>
      ) : history?.length === 0 ? (
        <p className="mt-6 max-w-md text-lg leading-relaxed text-dust">
          Nothing here yet. Add some study materials and your roadmap will be saved here.
        </p>
      ) : (
        <ul className="mt-8 divide-y divide-rule border-y border-rule">
          {history?.map((item) => {
            const learned = item.steps.filter((s) => item.learned.includes(s.concept)).length;
            return (
              <li key={item.id}>
                <Link
                  href={`/roadmap/${item.session_id}`}
                  className="flex flex-col gap-1 px-2 py-5 transition-colors hover:bg-board-raised sm:flex-row sm:items-baseline sm:justify-between sm:gap-8 sm:px-4"
                >
                  <span className="break-words font-display text-lg font-semibold leading-snug">
                    {getRoadmapTitle(item.steps)}
                  </span>
                  <span className="flex-shrink-0 text-sm text-dust">
                    {learned === item.steps.length
                      ? "Finished"
                      : learned > 0
                        ? `${learned} of ${item.steps.length} learned`
                        : `${item.steps.length} steps`},{" "}
                    {new Date(item.created_at).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {user && unclaimed.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-semibold">Made before you signed in</h2>
          <p className="mt-2 max-w-xl leading-relaxed text-dust">
            Anyone with the link can open these. Add them to your account to make them private and find them on your
            other devices.
          </p>
          <ul className="mt-4 divide-y divide-rule border-y border-rule">
            {unclaimed.map(({ sessionId, token, title }) => (
              <li
                key={sessionId}
                className="flex flex-col gap-3 px-2 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-4"
              >
                <Link href={`/roadmap/${sessionId}`} className="link break-words">
                  {title}
                </Link>
                <AddToAccount
                  sessionId={sessionId}
                  token={token}
                  title={title}
                  onAdded={() => {
                    loadUnclaimed();
                    loadHistory();
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
