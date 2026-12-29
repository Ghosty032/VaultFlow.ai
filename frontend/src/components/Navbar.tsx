"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import GoogleSignInButton from "@/components/GoogleSignInButton";

export default function Navbar() {
  const { user, loading, signOut } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-board">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="rounded font-display text-xl font-bold tracking-tight">
          VaultFlow<span className="text-mark">.ai</span>
        </Link>

        {!loading &&
          (user ? (
            <div className="flex items-center gap-4">
              <Link href="/dashboard" className="link whitespace-nowrap">
                My roadmaps
              </Link>
              <span className="hidden max-w-[14rem] truncate text-dust sm:block">{user.name || user.email}</span>
              <button
                type="button"
                onClick={() => signOut()}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-lg p-2 text-dust transition-colors hover:bg-board-raised hover:text-chalk"
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <GoogleSignInButton />
          ))}
      </nav>
    </header>
  );
}
