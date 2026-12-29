"use client";

import { useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, ChevronDown, MessageCircle } from "lucide-react";
import ArcRail from "@/components/ArcRail";
import { formatMinutes, type RoadmapStep, type StepLink } from "@/lib/roadmap";

interface StepPathProps {
  steps: RoadmapStep[];
  links: StepLink[];
  learned: string[];
  onToggleLearned: (concept: string) => void;
  onAsk: (question: string) => void;
}

const HEADER_CENTRE = 34; // middle of a step's title row

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function StepPath({ steps, links, learned, onToggleLearned, onAsk }: StepPathProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const [rail, setRail] = useState({ ys: [] as number[], width: 72, height: 0 });
  const [hovered, setHovered] = useState<number | null>(null);
  // undefined follows the next step to learn; null means everything is closed
  const [chosen, setChosen] = useState<number | null | undefined>(undefined);

  const isLearned = steps.map((s) => learned.includes(s.concept));
  const nextIndex = isLearned.indexOf(false);
  const open = chosen === undefined ? (nextIndex === -1 ? null : nextIndex) : chosen;

  // Steps change height as they open, so the points have to follow them
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () =>
      setRail({
        ys: Array.from(list.children, (li) => (li as HTMLElement).offsetTop + HEADER_CENTRE),
        width: list.parentElement!.clientWidth < 640 ? 72 : 168,
        height: list.offsetHeight,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [steps]);

  const goTo = (index: number) => {
    setChosen(index);
    document.getElementById(`step-${index}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const renderLinks = (label: string, indexes: number[], tone: string) =>
    indexes.length > 0 && (
      <div>
        <h4 className={`text-sm font-bold ${tone}`}>{label}</h4>
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {indexes.map((i) => (
            <li key={i}>
              <button type="button" onClick={() => goTo(i)} className="link text-left">
                {steps[i].concept}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <div className="relative">
      <ArcRail {...rail} links={links} active={hovered ?? open} learned={isLearned} />

      <ol ref={listRef} className="relative" style={{ paddingLeft: rail.width + 4 }}>
        {steps.map((step, i) => {
          const isOpen = open === i;
          const needs = links.filter((l) => l.to === i).map((l) => l.from);
          const opens = links.filter((l) => l.from === i).map((l) => l.to);
          const meta = [
            step.difficulty && capitalise(step.difficulty),
            step.estimated_minutes && formatMinutes(step.estimated_minutes),
          ].filter(Boolean);

          return (
            <li
              key={i}
              id={`step-${i}`}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className={`rounded-xl transition-colors ${isOpen ? "my-2 bg-board-raised" : "hover:bg-board-raised/50"}`}
            >
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`step-${i}-detail`}
                  onClick={() => setChosen(isOpen ? null : i)}
                  className="flex min-h-[68px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left sm:px-4"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-semibold leading-snug">
                      {step.concept}
                      {isLearned[i] && <span className="sr-only"> (learned)</span>}
                    </span>
                    <span className="block text-sm text-dust">
                      {i === nextIndex && <span className="font-bold text-mark">Up next. </span>}
                      {meta.join(", ")}
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-5 w-5 flex-shrink-0 text-dust transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>
              </h3>

              {isOpen && (
                <div id={`step-${i}-detail`} className="animate-fade-in space-y-5 px-3 pb-5 pt-1 sm:px-4">
                  <div className="markdown max-w-prose leading-relaxed">
                    <ReactMarkdown>{step.summary}</ReactMarkdown>
                  </div>

                  {renderLinks("Builds on", needs, "text-needs")}
                  {renderLinks("Leads to", opens, "text-opens")}

                  {step.pointer && (
                    <p className="break-words text-sm text-dust">
                      Read it in <span className="text-chalk">{step.pointer}</span>
                    </p>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleLearned(step.concept);
                        // Move on to the next step, unless this was an undo
                        setChosen(isLearned[i] ? i : undefined);
                      }}
                      className={isLearned[i] ? "btn-quiet" : "btn-primary py-2.5"}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {isLearned[i] ? "Mark as not learned" : "Mark as learned"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAsk(`Explain ${step.concept} in simple terms.`)}
                      className="btn-quiet"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      Ask about this
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
