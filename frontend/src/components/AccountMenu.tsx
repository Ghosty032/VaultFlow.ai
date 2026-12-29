"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { User } from "@/lib/api";

/** Shows which account is signed in, and signs out of it */
export default function AccountMenu({ user }: { user: User }) {
  const { signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const label = user.name || user.email || "Your account";

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [isOpen]);

  return (
    <div
      ref={menuRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        setIsOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-label={`Account: ${label}`}
        onClick={() => setIsOpen(!isOpen)}
        className="flex h-10 w-10 items-center justify-center rounded-full bg-mark font-display text-lg font-bold text-board-deep transition-colors hover:bg-chalk"
      >
        {Array.from(label)[0].toUpperCase()}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] animate-fade-in rounded-xl border border-rule bg-board-deep p-2 shadow-2xl shadow-black/40">
          <div className="px-3 py-2">
            <p className="break-words font-bold">{label}</p>
            {user.name && user.email && <p className="break-words text-sm text-dust">{user.email}</p>}
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-board-raised"
          >
            <LogOut className="h-4 w-4 text-dust" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
