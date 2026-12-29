'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { getHistory, type RoadmapHistoryItem } from '@/lib/api';
import { useUploadStore } from '@/lib/store';
import { Loader2, Calendar, Layout, ArrowRight, BookOpen } from 'lucide-react';

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const clearUploads = useUploadStore((s) => s.clearAll);
  const [history, setHistory] = useState<RoadmapHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      fetchHistory();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading]);

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const data = await getHistory();
      setHistory(data);
    } catch (err) {
      console.error('Failed to fetch history:', err);
      setError('Could not load your roadmap history.');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a0a0f] flex flex-col items-center justify-center p-6 text-center">
        <Layout className="w-16 h-16 text-zinc-700 mb-6" />
        <h1 className="text-2xl font-bold text-white mb-2">Sign in to view your history</h1>
        <p className="text-zinc-400 mb-8 max-w-sm">
          Keep track of all your AI-generated learning roadmaps in one place.
        </p>
        <Link 
          href="/"
          className="px-6 py-3 bg-white text-black rounded-xl font-bold hover:bg-zinc-200 transition-all"
        >
          Return Home
        </Link>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white pt-24 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <h1 className="text-4xl font-bold mb-2">My Roadmaps</h1>
            <p className="text-zinc-400">Manage and revisit your AI-generated learning paths.</p>
          </div>
          <Link 
            href="/"
            onClick={clearUploads}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold transition-all shadow-lg shadow-indigo-500/20"
          >
            Create New
          </Link>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 mb-8">
            {error}
          </div>
        )}

        {history.length === 0 ? (
          <div className="bg-white/5 border border-white/10 rounded-2xl p-12 text-center">
            <BookOpen className="w-12 h-12 text-zinc-600 mx-auto mb-4" />
            <h2 className="text-xl font-semibold mb-2 text-zinc-300">No roadmaps yet</h2>
            <p className="text-zinc-500 mb-8 max-w-xs mx-auto">
              Start by uploading a study material or link on the home page.
            </p>
            <Link 
              href="/"
              className="text-indigo-400 font-medium hover:text-indigo-300 transition-colors"
            >
              Get started now →
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {history.map((item) => (
              <Link 
                key={item.id} 
                href={`/roadmap/${item.session_id}`}
                className="group relative bg-white/[0.03] border border-white/10 rounded-2xl p-6 hover:bg-white/[0.06] transition-all hover:border-indigo-500/50 hover:shadow-2xl hover:shadow-indigo-500/10"
              >
                <div className="flex justify-between items-start mb-4">
                  <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 group-hover:bg-indigo-500 group-hover:text-white transition-colors">
                    <Layout className="w-5 h-5" />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <Calendar className="w-3.5 h-3.5" />
                    {new Date(item.created_at).toLocaleDateString()}
                  </div>
                </div>
                
                <h3 className="text-lg font-bold text-zinc-200 group-hover:text-white transition-colors mb-2 line-clamp-2">
                  Roadmap for Session
                </h3>
                <p className="text-sm text-zinc-500 mb-6 font-mono text-xs opacity-60">
                  {item.session_id}
                </p>

                <div className="flex items-center justify-between mt-auto">
                  <span className="text-xs font-medium px-2 py-1 rounded bg-white/5 text-zinc-400">
                    {item.steps.length} Steps
                  </span>
                  <div className="flex items-center text-sm font-bold text-indigo-400 group-hover:translate-x-1 transition-transform">
                    View <ArrowRight className="w-4 h-4 ml-1" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
