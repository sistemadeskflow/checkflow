'use client';

import { useTheme } from '@/lib/theme';
import NotificationBell from './NotificationBell';

export default function TopBar({ title, acoes }: { title: string; acoes?: React.ReactNode }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header
      className="flex items-center justify-between px-4 h-14 shrink-0"
      style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-1)' }}
    >
      <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-1)' }}>
        {title}
      </h1>
      <div className="flex items-center gap-2">
        {acoes}
        <NotificationBell />
        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
          className="w-8 h-8 flex items-center justify-center rounded-md"
          style={{ color: 'var(--text-2)', border: '1px solid var(--border)' }}
        >
          <i className={theme === 'dark' ? 'ri-sun-line' : 'ri-moon-line'} />
        </button>
      </div>
    </header>
  );
}
