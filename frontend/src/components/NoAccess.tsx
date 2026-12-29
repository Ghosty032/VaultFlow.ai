"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { signInHref } from "@/lib/signIn";
import { useUploadStore } from "@/lib/store";

/** Shown in place of a roadmap that belongs to another account */
export default function NoAccess() {
  const { user, expired } = useAuth();
  const pathname = usePathname();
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
          : expired
            ? "Your sign-in ran out. If this is yours, sign in again to open it."
            : "If it's yours, sign in to open it."}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-5">
        {!user && (
          <Link href={signInHref(pathname)} className="btn-primary">
            Sign in
          </Link>
        )}
        <Link href="/" onClick={clearUploads} className={user ? "btn-primary" : "link"}>
          Make a new roadmap
        </Link>
      </div>
    </main>
  );
}
