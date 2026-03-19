'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { LogIn, LogOut, User as UserIcon, Loader2 } from 'lucide-react';

export default function Navbar() {
  const { user, loading, signInWithGoogle, signOut } = useAuth();

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-black/40 backdrop-blur-md border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center">
            <Link href="/" className="flex items-center space-x-2 group">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center group-hover:scale-110 transition-transform duration-200 shadow-lg shadow-indigo-500/20">
                <span className="text-white font-bold text-lg">V</span>
              </div>
              <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-white/60 tracking-tight">
                VaultFlow<span className="text-indigo-400">.ai</span>
              </span>
            </Link>
          </div>

          <div className="flex items-center space-x-4">
            {loading ? (
              <Loader2 className="w-5 h-5 text-zinc-400 animate-spin" />
            ) : user ? (
              <div className="flex items-center space-x-4">
                <div className="flex items-center space-x-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10">
                  {user.user_metadata.avatar_url ? (
                    <img 
                      src={user.user_metadata.avatar_url} 
                      alt="Avatar" 
                      className="w-6 h-6 rounded-full border border-white/20"
                    />
                  ) : (
                    <UserIcon className="w-4 h-4 text-indigo-400" />
                  )}
                  <span className="text-sm font-medium text-zinc-300 hidden sm:block">
                    {user.user_metadata.full_name || user.email}
                  </span>
                </div>
                <Link 
                  href="/dashboard"
                  className="text-sm font-medium text-zinc-400 hover:text-white transition-colors duration-200"
                >
                  My Roadmaps
                </Link>
                <button
                  onClick={() => signOut()}
                  className="p-2 text-zinc-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors duration-200"
                  title="Sign Out"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => signInWithGoogle()}
                className="flex items-center space-x-2 px-4 py-2 bg-white text-black rounded-lg font-semibold hover:bg-zinc-200 transition-all duration-200 shadow-lg shadow-white/10"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
