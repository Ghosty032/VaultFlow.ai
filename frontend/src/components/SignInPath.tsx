"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ArcRail from "@/components/ArcRail";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { useAuth } from "@/context/AuthContext";
import { readUnclaimed } from "@/lib/unclaimed";

const TITLE_CENTRE = 16; // middle of a point's title
const LINKS = [
  { from: 0, to: 1 },
  { from: 0, to: 2 },
  { from: 0, to: 3 },
];

/** Signing in, drawn as the first step of a path that leads to what it makes possible */
export default function SignInPath({ next }: { next: string }) {
  const { user, loading, expired } = useAuth();
  const router = useRouter();
  const listRef = useRef<HTMLUListElement>(null);
  const [rail, setRail] = useState({ ys: [] as number[], width: 56, height: 0 });
  const [isDone, setIsDone] = useState(false);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => setWaiting(Object.values(readUnclaimed()).filter((r) => r.title).length), []);

  // Leave time to see the path fill in, unless they were signed in to begin with
  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => router.replace(next), isDone ? 1600 : 0);
    return () => clearTimeout(timer);
  }, [user, isDone, next, router]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () =>
      setRail({
        ys: Array.from(list.children, (li) => (li as HTMLElement).offsetTop + TITLE_CENTRE),
        width: list.parentElement!.clientWidth < 520 ? 56 : 132,
        height: list.offsetHeight,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const unlocks = [
    { title: "Your roadmaps are private", detail: "Only you can open the ones you make." },
    { title: "Your progress goes with you", detail: "Steps and quiz scores are the same on your phone and computer." },
    waiting > 0
      ? {
          title: waiting === 1 ? "Your earlier roadmap can join" : `Your ${waiting} earlier roadmaps can join`,
          detail: `You made ${waiting === 1 ? "it" : "them"} in this browser. Add ${waiting === 1 ? "it" : "them"} from My roadmaps.`,
        }
      : { title: "Your roadmaps are all in one place", detail: "Find every one you make under My roadmaps." },
  ];

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-20">
      <h1 className="font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
        {expired ? "Sign in again" : "Keep what you learn"}
      </h1>
      {expired && (
        <p className="mt-3 text-lg text-dust">You were signed out because it&apos;s been a while. Nothing was lost.</p>
      )}

      <div className="relative mt-10 sm:mt-12">
        <ArcRail
          {...rail}
          links={LINKS}
          active={0}
          learned={isDone ? [true, true, true, true] : undefined}
          justLearned={isDone ? 0 : null}
          motion="draw"
          numbered={false}
        />
        <ul ref={listRef} style={{ paddingLeft: rail.width + 12 }}>
          <li className="pb-10">
            <h2 className="font-display text-xl font-semibold leading-8">
              {isDone && user ? `Hello, ${user.name || user.email}` : "Sign in with Google"}
            </h2>
            <div className="mt-3 min-h-[7rem]">
              {isDone ? (
                <p role="status" className="animate-fade-in text-mark">
                  You&apos;re signed in. Taking you back.
                </p>
              ) : (
                !loading &&
                !user && (
                  <>
                    <GoogleSignInButton onSignedIn={() => setIsDone(true)} />
                    <p className="mt-3 max-w-sm text-sm leading-relaxed text-dust">
                      New here? This makes your account too. Google shares your name, email and picture, and nothing
                      from your Drive.
                    </p>
                  </>
                )
              )}
            </div>
          </li>
          {unlocks.map(({ title, detail }) => (
            <li key={title} className="pb-7 last:pb-0">
              <h2 className="font-display text-lg font-semibold leading-8">{title}</h2>
              <p className="leading-relaxed text-dust">{detail}</p>
            </li>
          ))}
        </ul>
      </div>

      {!isDone && (
        <p className="mt-12 text-dust">
          Not now?{" "}
          <Link href="/" className="link">
            Make a roadmap without signing in
          </Link>
          . Anyone with its link can open it.
        </p>
      )}
    </main>
  );
}
