'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { ROLES } from '@/lib/rotulos';
import type { Role } from '@/lib/types';
import ChangePasswordModal from './ChangePasswordModal';
import Logo from './Logo';

type NavEntry =
  | { kind: 'link'; href: string; label: string; icon: string; roles?: Role[] }
  | { kind: 'section'; label: string; roles?: Role[] };

const GESTAO: Role[] = ['ADMIN', 'GESTOR'];
const ADMIN: Role[] = ['ADMIN'];

const NAV_ITEMS: NavEntry[] = [
  { kind: 'link', href: '/recepcao', label: 'Recepção', icon: 'ri-inbox-archive-line' },
  { kind: 'link', href: '/fila', label: 'Fila de checklists', icon: 'ri-list-check-3' },
  { kind: 'link', href: '/alteracoes', label: 'Alterações do cliente', icon: 'ri-file-edit-line' },
  { kind: 'link', href: '/pendencias', label: 'Conferência por setor', icon: 'ri-layout-column-line' },
  { kind: 'link', href: '/checklists', label: 'Todas as OPs', icon: 'ri-briefcase-line' },
  { kind: 'link', href: '/linha-tempo', label: 'Linha do tempo da OP', icon: 'ri-time-line' },
  { kind: 'section', label: 'Configurações' },
  { kind: 'link', href: '/configuracoes/clientes', label: 'Clientes', icon: 'ri-contacts-line' },
  { kind: 'link', href: '/configuracoes/checklists', label: 'Checklists', icon: 'ri-clipboard-line', roles: GESTAO },
  { kind: 'link', href: '/configuracoes/banco-mestre', label: 'Banco Mestre', icon: 'ri-database-2-line', roles: GESTAO },
  { kind: 'link', href: '/configuracoes/fluxo', label: 'Fluxo entre setores', icon: 'ri-git-branch-line', roles: GESTAO },
  { kind: 'link', href: '/configuracoes/setores', label: 'Setores', icon: 'ri-building-2-line', roles: GESTAO },
  { kind: 'link', href: '/configuracoes/usuarios', label: 'Usuários', icon: 'ri-team-line', roles: ADMIN },
  { kind: 'link', href: '/configuracoes/geral', label: 'Configurações Gerais', icon: 'ri-settings-3-line', roles: GESTAO },
  { kind: 'link', href: '/configuracoes/auditoria', label: 'Auditoria', icon: 'ri-history-line', roles: ADMIN },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const visiveis = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));

  return (
    <aside
      className="flex flex-col h-full shrink-0 transition-all duration-150"
      style={{ width: collapsed ? 56 : 240, background: 'var(--bg-1)', borderRight: '1px solid var(--border)' }}
    >
      <div className="flex items-center justify-between px-3 h-14 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        {!collapsed && <Logo />}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="w-7 h-7 flex items-center justify-center rounded"
          style={{ color: 'var(--text-3)' }}
        >
          <i className={collapsed ? 'ri-menu-unfold-line' : 'ri-menu-fold-line'} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        {visiveis.map((item, idx) => {
          if (item.kind === 'section') {
            return collapsed ? null : (
              <div key={`section-${idx}`} className="px-2.5 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>
                {item.label}
              </div>
            );
          }
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] transition-colors"
              style={{ background: active ? 'var(--accent-dim)' : 'transparent', color: active ? 'var(--accent)' : 'var(--text-2)' }}
            >
              <i className={`${item.icon} text-base shrink-0`} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="p-2 shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
        {!collapsed && user && (
          <button onClick={() => setChangingPassword(true)} title="Trocar senha" className="w-full text-left px-2 py-1.5 mb-1 rounded-md">
            <div className="text-[12px]" style={{ color: 'var(--text-1)' }}>
              {user.name}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
              {ROLES[user.role]} · clique para trocar a senha
            </div>
          </button>
        )}
        <button onClick={logout} className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px]" style={{ color: 'var(--text-3)' }}>
          <i className="ri-logout-box-line text-base shrink-0" />
          {!collapsed && <span>Sair</span>}
        </button>
      </div>

      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </aside>
  );
}
