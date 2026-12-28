'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { GOOGLE_CLIENT_ID, GOOGLE_IDENTITY_URL, loadScript } from '@/lib/google';

export default function GoogleSignInButton() {
  const { signIn } = useAuth();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    loadScript(GOOGLE_IDENTITY_URL)
      .then(() => {
        if (cancelled || !buttonRef.current) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: ({ credential }) => {
            setError(null);
            signIn(credential).catch((err) =>
              setError(err?.response?.data?.detail || 'Sign-in failed. Please try again.')
            );
          },
        });
        google.accounts.id.renderButton(buttonRef.current, { theme: 'outline', size: 'large', text: 'signin' });
      })
      .catch(() => {
        if (!cancelled) setError('Could not load Google sign-in.');
      });

    return () => {
      cancelled = true;
    };
  }, [signIn]);

  if (!GOOGLE_CLIENT_ID) {
    return <span className="text-sm text-zinc-500">Sign-in not set up</span>;
  }

  return (
    <div className="flex items-center space-x-3">
      {error && <span role="alert" className="text-sm text-red-400">{error}</span>}
      <div ref={buttonRef} />
    </div>
  );
}
