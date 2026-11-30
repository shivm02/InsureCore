'use client';

import React, { useEffect, useState } from 'react';
import { AuthUser, getStoredUser, getStoredToken } from '@/lib/api';
import { LoginView } from '@/components/LoginView';
import { InsureCoreWorkbench } from '@/components/InsureCoreWorkbench';

export default function HomePage() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const stored = getStoredUser();
    if (token && stored) {
      setUser(stored);
    }
    setReady(true);
  }, []);

  if (!ready) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center text-xs text-muted font-mono">
        Loading InsureCore Workbench...
      </div>
    );
  }

  if (!user) {
    return <LoginView onSuccess={(u) => setUser(u)} />;
  }

  return <InsureCoreWorkbench user={user} onLogout={() => setUser(null)} />;
}
