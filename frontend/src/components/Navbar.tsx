"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AccountMenu from "@/components/AccountMenu";
import { useAuth } from "@/context/AuthContext";
import { signInHref } from "@/lib/signIn";

export default function Navbar() {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-board">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="rounded font-display text-xl font-bold tracking-tight">
          VaultFlow<span className="text-mark">.ai</span>
        </Link>

        {!loading &&
          (user ? (
            <div className="flex items-center gap-4 sm:gap-5">
              <Link href="/dashboard" className="link whitespace-nowrap">
                My roadmaps
              </Link>
              <AccountMenu user={user} />
            </div>
          ) : (
            pathname !== "/sign-in" && (
              <Link href={signInHref(pathname)} className="btn-quiet py-2">
                Sign in
              </Link>
            )
          ))}
      </nav>
    </header>
  );
}
