"use client";

import { useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { saveFinishImage } from "@/lib/finishImage";
import type { Progress } from "@/lib/progress";
import { formatMinutes, getRoadmapTitle, type RoadmapStep, type StepLink } from "@/lib/roadmap";
import { useUploadStore } from "@/lib/store";

interface FinishSummaryProps {
  steps: RoadmapStep[];
  links: StepLink[];
  progress: Progress;
}

/** Shown in place of the progress bar once every step is learned */
export default function FinishSummary({ steps, links, progress }: FinishSummaryProps) {
  const [failed, setFailed] = useState(false);
  const clearUploads = useUploadStore((s) => s.clearAll);

  const minutes = steps.reduce((sum, s) => sum + (s.estimated_minutes || 0), 0);
  const scores = steps.flatMap((s) => progress.scores[s.concept] ?? []);
  const right = scores.reduce((sum, s) => sum + s.right, 0);
  const asked = scores.reduce((sum, s) => sum + s.total, 0);

  const facts = [
    `${steps.length} ${steps.length === 1 ? "idea" : "ideas"} learned`,
    minutes > 0 && `${formatMinutes(minutes)} of study`,
    asked > 0 && `${right} of ${asked} questions right`,
    progress.finishedAt &&
      `finished ${new Date(progress.finishedAt).toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
      })}`,
  ].filter((fact): fact is string => !!fact);

  const handleSave = () => {
    setFailed(false);
    saveFinishImage({
      title: getRoadmapTitle(steps),
      summary: facts.join(", "),
      concepts: steps.map((s) => s.concept),
      links,
    }).catch(() => setFailed(true));
  };

  return (
    <section role="status" className="mt-6 max-w-2xl animate-fade-in rounded-xl bg-mark p-6 text-board-deep sm:p-8">
      <h2 className="font-display text-2xl font-bold sm:text-3xl">You finished the whole path</h2>
      <p className="mt-2 text-lg leading-relaxed">
        {facts.join(", ")}. You started with {steps[0].concept} and can now follow{" "}
        {steps[steps.length - 1].concept}.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-5">
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-2 rounded-lg bg-board-deep px-5 py-3 font-bold text-chalk transition-colors hover:bg-board focus-visible:outline-board-deep"
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          Save as a picture
        </button>
        <Link
          href="/"
          onClick={clearUploads}
          className="font-bold underline underline-offset-4 focus-visible:outline-board-deep"
        >
          Start a new roadmap
        </Link>
      </div>
      {failed && (
        <p role="alert" className="mt-3 font-bold">
          The picture couldn&apos;t be saved in this browser. A screenshot works too.
        </p>
      )}
    </section>
  );
}
