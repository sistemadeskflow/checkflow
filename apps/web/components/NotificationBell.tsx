'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '@/lib/hooks';
import { tempoDesde } from '@/lib/rotulos';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { data: notifications } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unreadCount = notifications?.filter((n) => !n.read).length ?? 0;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Notificações"
        className="relative w-8 h-8 flex items-center justify-center rounded-md"
        style={{ color: 'var(--text-2)', border: '1px solid var(--border)' }}
      >
        <i className="ri-notification-3-line" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center text-[9px] font-bold"
            style={{ background: 'var(--c-err)', color: '#fff' }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-10 z-50 w-80 max-h-96 overflow-y-auto rounded-lg shadow-lg"
            style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
          >
            <div
              className="flex items-center justify-between px-3 py-2 sticky top-0"
              style={{ background: 'var(--bg-1)', borderBottom: '1px solid var(--border)' }}
            >
              <span className="text-[12px] font-semibold" style={{ color: 'var(--text-1)' }}>
                Notificações
              </span>
              {unreadCount > 0 && (
                <button onClick={() => markAllRead.mutate()} className="text-[11px]" style={{ color: 'var(--accent)' }}>
                  Marcar todas como lidas
                </button>
              )}
            </div>

            {(!notifications || notifications.length === 0) && (
              <p className="text-[12px] px-3 py-6 text-center" style={{ color: 'var(--text-3)' }}>
                Nenhuma notificação
              </p>
            )}

            {notifications?.map((n) => (
              <Link
                key={n.id}
                href={n.checklistId ? `/checklists/${n.checklistId}` : '#'}
                onClick={() => {
                  if (!n.read) markRead.mutate(n.id);
                  setOpen(false);
                }}
                className="flex items-start gap-2 px-3 py-2.5"
                style={{ borderTop: '1px solid var(--border)', background: n.read ? undefined : 'var(--accent-dim)' }}
              >
                {!n.read && <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ background: 'var(--accent)' }} />}
                <div className={n.read ? 'ml-3.5' : ''}>
                  <p className="text-[12px]" style={{ color: 'var(--text-1)' }}>
                    {n.message}
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
                    {tempoDesde(n.createdAt)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
