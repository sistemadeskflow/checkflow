'use client';

import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { useRequireAuth } from '@/lib/auth';
import { useTempoReal } from '@/lib/hooks';

export default function AppShell({ title, acoes, children }: { title: string; acoes?: React.ReactNode; children: React.ReactNode }) {
  const { user, loading } = useRequireAuth();
  useTempoReal(!!user);

  if (loading || !user) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ background: 'var(--bg-0)' }}>
        <i className="ri-loader-4-line animate-spin text-2xl" style={{ color: 'var(--accent)' }} />
      </div>
    );
  }

  return (
    <div className="flex h-screen" style={{ background: 'var(--bg-0)' }}>
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0">
        <TopBar title={title} acoes={acoes} />
        <main className="flex-1 overflow-auto p-4">{children}</main>
      </div>
    </div>
  );
}
