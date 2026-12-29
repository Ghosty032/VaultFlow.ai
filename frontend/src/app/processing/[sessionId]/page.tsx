"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import ItemStatus from "@/components/ItemStatus";
import NoAccess from "@/components/NoAccess";
import { useAuth } from "@/context/AuthContext";
import { getSessionStatus, getSessionFacts, isNoAccess } from "@/lib/api";
import { SEED_FACTS } from "@/lib/facts";
import { useUploadStore, type ItemStatus as Status } from "@/lib/store";

interface SessionItem {
  id: string;
  original_name: string;
  status: Status;
  error_message?: string;
}

export default function ProcessingPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const clearAll = useUploadStore((s) => s.clearAll);
  const updateFromSession = useUploadStore((s) => s.updateFromSession);

  const [facts, setFacts] = useState<string[]>(SEED_FACTS);
  const [factIndex, setFactIndex] = useState(0);

  const { data: session, isError, error } = useQuery({
    queryKey: ["session", sessionId, user?.id],
    queryFn: () => getSessionStatus(sessionId),
    retry: (failures, err) => !isNoAccess(err) && failures < 3,
    refetchInterval: (query) => (isNoAccess(query.state.error) ? false : 2000),
    enabled: !!sessionId && !authLoading,
  });

  // Swap in facts about the user's own topic when there are any
  useEffect(() => {
    getSessionFacts(sessionId).then((topicFacts) => {
      if (topicFacts.length > 0) {
        setFacts(topicFacts);
        setFactIndex(0);
      }
    });
  }, [sessionId]);

  useEffect(() => {
    const timer = setInterval(() => setFactIndex((prev) => (prev + 1) % facts.length), 7000);
    return () => clearInterval(timer);
  }, [facts.length]);

  // Keep the upload queue's statuses in step
  useEffect(() => {
    if (session) updateFromSession(session);
  }, [session, updateFromSession]);

  const items: SessionItem[] = session?.items ?? [];
  const isDone = session?.status === "done";
  const hasErrors = session?.status === "done_with_errors";
  const allFailed = hasErrors && session.done === 0;
  const finished = (session?.done ?? 0) + (session?.errors ?? 0);

  useEffect(() => {
    if (!isDone) return;
    const timer = setTimeout(() => router.push(`/roadmap/${sessionId}`), 1000);
    return () => clearTimeout(timer);
  }, [isDone, sessionId, router]);

  if (isNoAccess(error)) return <NoAccess />;

  const heading = isDone
    ? "Your materials are ready"
    : allFailed
      ? "None of your materials could be read"
      : hasErrors
        ? "Some of your materials couldn't be read"
        : "Reading your materials";

  return (
    <main className="mx-auto max-w-xl px-4 py-12 sm:py-20">
      <h1 role="status" className="font-display text-3xl font-bold leading-tight sm:text-4xl">
        {heading}
      </h1>

      {isError && (
        <p role="alert" className="mt-4 text-fault">
          The server isn&apos;t responding. This page keeps checking, so you can leave it open.
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="mt-6 h-2 overflow-hidden rounded-full bg-board-deep">
            <div
              className="h-full rounded-full bg-mark transition-[width] duration-500"
              style={{ width: `${(finished / items.length) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-dust">
            {session.done} of {items.length} ready
          </p>

          <ul className="mt-6 divide-y divide-rule border-y border-rule">
            {items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate" title={item.original_name}>{item.original_name}</p>
                  {item.status === "error" && item.error_message && (
                    <p className="break-words text-sm text-fault">{item.error_message}</p>
                  )}
                </div>
                <ItemStatus status={item.status} />
              </li>
            ))}
          </ul>
        </>
      )}

      {hasErrors ? (
        <div className="mt-8 flex flex-wrap items-center gap-5">
          {!allFailed && (
            <button type="button" onClick={() => router.push(`/roadmap/${sessionId}`)} className="btn-primary">
              Continue without them
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              clearAll();
              router.push("/");
            }}
            className={allFailed ? "btn-primary" : "link"}
          >
            Start over with new materials
          </button>
        </div>
      ) : (
        <div className="mt-12 min-h-[7rem]">
          <h2 className="font-bold">While you wait</h2>
          <p key={factIndex} className="mt-2 animate-fade-in leading-relaxed text-dust">
            {facts[factIndex]}
          </p>
        </div>
      )}
    </main>
  );
}
