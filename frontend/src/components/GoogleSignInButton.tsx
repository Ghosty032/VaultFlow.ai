"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { GOOGLE_CLIENT_ID, GOOGLE_IDENTITY_URL, loadScript } from "@/lib/google";

/** Google's own button, which their rules don't let us restyle, plus everything that can happen around it */
export default function GoogleSignInButton({ onSignedIn }: { onSignedIn: () => void }) {
  const { signIn } = useAuth();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "blocked" | "checking">("loading");
  const [error, setError] = useState<string | null>(null);

  // Google keeps the first callback it is given, so it has to reach the latest one
  const onSignedInRef = useRef(onSignedIn);
  onSignedInRef.current = onSignedIn;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    setStatus("loading");

    loadScript(GOOGLE_IDENTITY_URL)
      .then(() => {
        if (cancelled || !buttonRef.current) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: async ({ credential }) => {
            setError(null);
            setStatus("checking");
            try {
              await signIn(credential);
              onSignedInRef.current();
            } catch (err) {
              const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
              setError(typeof detail === "string" ? detail : "The server didn't respond. Try again in a moment.");
              setStatus("ready");
            }
          },
        });
        google.accounts.id.renderButton(buttonRef.current, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          width: "240",
        });
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("blocked");
      });

    return () => {
      cancelled = true;
    };
  }, [signIn, attempt]);

  if (!GOOGLE_CLIENT_ID) {
    return <p className="text-dust">Sign-in isn&apos;t set up on this site yet. Everything else works without it.</p>;
  }

  if (status === "blocked") {
    return (
      <div role="alert">
        <p className="text-fault">
          Google&apos;s button couldn&apos;t load. Check your connection, and turn off any ad blocker for this page.
        </p>
        <button type="button" onClick={() => setAttempt(attempt + 1)} className="btn-quiet mt-3">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Holds the button's place, so nothing moves when it arrives */}
      <div className="relative h-11">
        {/* On a dark page, browsers put a white box behind Google's frame unless it is marked as light */}
        <div
          ref={buttonRef}
          style={{ colorScheme: "light" }}
          className={status === "checking" ? "invisible" : undefined}
        />
        {status !== "ready" && (
          <p role="status" className="absolute inset-0 flex items-center gap-2 text-dust">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {status === "checking" ? "Signing you in" : "Loading Google sign-in"}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-fault">
          {error}
        </p>
      )}
    </div>
  );
}
