"use client";

import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useUploadStore } from "@/lib/store";

/** Shown in place of a roadmap that belongs to another account */
export default function NoAccess() {
  const { user } = useAuth();
  const clearUploads = useUploadStore((s) => s.clearAll);

  return (
    <main className="mx-auto max-w-xl px-4 py-16 sm:py-24">
      <h1 className="font-display text-3xl font-bold">You can&apos;t open this roadmap</h1>
      <p className="mt-3 text-lg leading-relaxed text-dust">
        It&apos;s private to the account that made it, or it no longer exists.
      </p>
      <p className="mt-3 break-words text-lg leading-relaxed text-dust">
        {user
          ? `You're signed in as ${user.email || user.name}. If you made it with another account, switch to that one.`
          : "If it's yours, sign in at the top of the page to open it."}
      </p>
      <Link href="/" onClick={clearUploads} className="btn-primary mt-8">
        Make a new roadmap
      </Link>
    </main>
  );
}
