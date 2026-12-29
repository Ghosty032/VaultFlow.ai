"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import ArcRail from "@/components/ArcRail";
import { uploadFiles } from "@/lib/api";

const ROW = 44;
const RAIL = 128;
const STEPS = ["Limits", "Vectors and matrices", "Derivatives", "The chain rule", "Gradient descent", "Backpropagation"];
const LINKS = [
  { from: 0, to: 2 },
  { from: 2, to: 3 },
  { from: 2, to: 4 },
  { from: 1, to: 4 },
  { from: 3, to: 5 },
  { from: 4, to: 5 },
  { from: 1, to: 5 },
];

/** A small finished roadmap, with a demo that builds one from the same notes */
export default function ExamplePath() {
  const router = useRouter();
  const [isStarting, setIsStarting] = useState(false);
  const [failed, setFailed] = useState(false);

  // A real upload, kept apart from anything waiting in the visitor's own queue
  const startDemo = async () => {
    setIsStarting(true);
    setFailed(false);
    try {
      const response = await fetch("/calculus-notes.pdf");
      if (!response.ok) throw new Error("Demo notes missing");
      const notes = new File([await response.blob()], "Calculus_Notes.pdf", { type: "application/pdf" });
      const { session_id } = await uploadFiles([notes]);
      router.push(`/processing/${session_id}`);
    } catch {
      setFailed(true);
      setIsStarting(false);
    }
  };

  return (
    <figure>
      <div className="relative">
        <ArcRail
          ys={STEPS.map((_, i) => (i + 0.5) * ROW)}
          links={LINKS}
          width={RAIL}
          height={STEPS.length * ROW}
          motion="draw"
        />
        <ol style={{ paddingLeft: RAIL + 12 }}>
          {STEPS.map((step) => (
            <li key={step} style={{ height: ROW }} className="flex items-center font-display text-lg font-semibold">
              {step}
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-4 max-w-sm text-sm text-dust">
        An example from calculus notes. Each arc joins an idea to one that needs it.
      </figcaption>
      <button type="button" onClick={startDemo} disabled={isStarting} className="btn-quiet mt-4">
        {isStarting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Try it with these notes
      </button>
      <p className="mt-2 text-sm text-dust">
        Builds a new roadmap from 6 pages of notes, in about a minute.{" "}
        <a href="/calculus-notes.pdf" target="_blank" rel="noreferrer" className="link">
          Read the notes
        </a>
      </p>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-fault">
          The demo couldn&apos;t start. Check that the server is running and try again.
        </p>
      )}
    </figure>
  );
}
