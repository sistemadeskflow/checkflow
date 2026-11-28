'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? '/fila' : '/login');
  }, [user, loading, router]);

  return (
    <div className="flex items-center justify-center h-screen" style={{ background: 'var(--bg-0)' }}>
      <i className="ri-loader-4-line animate-spin text-2xl" style={{ color: 'var(--accent)' }} />
    </div>
  );
}
