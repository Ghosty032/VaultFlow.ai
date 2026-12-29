"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { getQuiz } from "@/lib/api";

interface QuickCheckProps {
  sessionId: string;
  concept: string;
  onPass: (score: { right: number; total: number }) => void;
  onSkip: () => void;
  onClose: () => void;
}

const PASS_SHARE = 0.6; // 2 of 3, or both of 2

export default function QuickCheck({ sessionId, concept, onPass, onSkip, onClose }: QuickCheckProps) {
  const [position, setPosition] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [missed, setMissed] = useState<number[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const { data: questions, isFetching, isError, refetch } = useQuery({
    queryKey: ["quiz", sessionId, concept],
    queryFn: () => getQuiz(sessionId, concept),
    staleTime: Infinity,
    retry: false,
  });

  // Move keyboard and screen reader users along with each new question
  useEffect(() => {
    if (questions) headingRef.current?.focus();
  }, [position, questions]);

  if (isFetching) {
    return (
      <p role="status" className="flex items-center gap-2 text-dust">
        <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" aria-hidden="true" />
        Writing questions from your notes. This takes about 10 seconds the first time.
      </p>
    );
  }

  if (isError || !questions?.length) {
    return (
      <div role="alert">
        <p className="text-fault">Questions couldn&apos;t be written for this step.</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => refetch()} className="btn-quiet">
            Try again
          </button>
          <button type="button" onClick={onSkip} className="link">
            Mark as learned without it
          </button>
        </div>
      </div>
    );
  }

  const total = questions.length;
  const right = total - missed.length;

  if (position === total) {
    // Only reached without a pass: passing closes the check straight away
    const pages = Array.from(new Set(missed.map((i) => questions[i].pointer)));
    return (
      <div>
        <h4 ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
          {right} of {total} right
        </h4>
        <p className="mt-1 text-dust">
          Reread <span className="break-words text-chalk">{pages.join(" and ")}</span>, then try again.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setPosition(0);
              setPicked(null);
              setMissed([]);
            }}
            className="btn-primary py-2.5"
          >
            Try again
          </button>
          <button type="button" onClick={onSkip} className="link">
            Mark as learned anyway
          </button>
        </div>
      </div>
    );
  }

  const { question, options, answer, quote, pointer } = questions[position];
  const isLast = position === total - 1;

  const next = () => {
    if (isLast && right / total >= PASS_SHARE) {
      onPass({ right, total });
      return;
    }
    setPosition(position + 1);
    setPicked(null);
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 text-sm text-dust">
        <span>
          Question {position + 1} of {total}
        </span>
        <button type="button" onClick={onClose} className="link">
          Close
        </button>
      </div>
      <h4 ref={headingRef} tabIndex={-1} className="mt-2 font-display text-lg font-semibold leading-snug outline-none">
        {question}
      </h4>

      <ul className="mt-3 space-y-2">
        {options.map((option, i) => {
          const isAnswer = picked !== null && i === answer;
          const isMistake = picked === i && i !== answer;
          return (
            <li key={option}>
              <button
                type="button"
                disabled={picked !== null}
                onClick={() => {
                  setPicked(i);
                  if (i !== answer) setMissed([...missed, position]);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                  isAnswer
                    ? "border-mark text-mark"
                    : isMistake
                      ? "border-fault text-fault"
                      : picked !== null
                        ? "border-rule text-dust"
                        : "border-rule hover:border-dust hover:bg-board"
                }`}
              >
                <span className="min-w-0 break-words">{option}</span>
                {isAnswer && <Check className="h-5 w-5 flex-shrink-0" aria-label="Correct answer" />}
                {isMistake && <X className="h-5 w-5 flex-shrink-0" aria-label="Your answer" />}
              </button>
            </li>
          );
        })}
      </ul>

      <div role="status">
        {picked !== null && (
          <div className="mt-4 animate-fade-in">
            <p className={`font-bold ${picked === answer ? "text-mark" : "text-fault"}`}>
              {picked === answer ? "Right." : "Not quite."}
            </p>
            <p className="mt-1 leading-relaxed">&ldquo;{quote}&rdquo;</p>
            <p className="mt-1 break-words text-sm text-dust">{pointer}</p>
          </div>
        )}
      </div>
      {picked !== null && (
        <button type="button" onClick={next} className="btn-primary mt-4 py-2.5">
          {isLast ? "Finish" : "Next question"}
        </button>
      )}
    </div>
  );
}
