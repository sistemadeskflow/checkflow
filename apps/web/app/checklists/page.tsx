'use client';

import { useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import LinhaChecklist from '@/components/checklist/LinhaChecklist';
import { Vazio, inputStyle } from '@/components/ui/form';
import { useChecklists } from '@/lib/hooks';
import { useAgora } from '@/lib/useAgora';
import { STATUS_CHECKLIST } from '@/lib/rotulos';
import type { StatusChecklist } from '@/lib/types';

const FILTROS: (StatusChecklist | '')[] = ['', 'EM_PREENCHIMENTO', 'COM_PENDENCIA', 'APROVADO', 'CANCELADO'];

export default function ChecklistsPage() {
  const [status, setStatus] = useState<StatusChecklist | ''>('');
  const [q, setQ] = useState('');
  const { data, isLoading } = useChecklists({ status, q });
  const agora = useAgora();

  return (
    <AppShell
      title="Todas as OPs"
      acoes={
        <Link href="/recepcao" className="flex items-center gap-1.5 h-8 px-3 rounded-md text-[12px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
          <i className="ri-add-line" /> Nova OP
        </Link>
      }
    >
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-[240px]">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-[13px]" style={{ color: 'var(--text-3)' }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por OP, cliente, endereço de rede, orçamento…"
            className="w-full pl-9 pr-3 py-2 rounded-md text-[13px] outline-none"
            style={inputStyle}
          />
        </div>
        <div className="flex gap-1">
          {FILTROS.map((f) => {
            const ativo = status === f;
            return (
              <button
                key={f || 'todos'}
                onClick={() => setStatus(f)}
                className="px-2.5 py-1.5 rounded-md text-[12px]"
                style={{ background: ativo ? 'var(--accent)' : 'var(--bg-1)', color: ativo ? '#00131c' : 'var(--text-2)', border: '1px solid var(--border)' }}
              >
                {f ? STATUS_CHECKLIST[f].texto : 'Todos'}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
      {data && data.length === 0 && <Vazio icone="ri-list-check-3" texto="Nenhuma OP encontrada" />}
      {data && data.length > 0 && (
        <div className="rounded-lg overflow-hidden divide-y" style={{ border: '1px solid var(--border)', borderColor: 'var(--border)' }}>
          {data.map((c) => (
            <div key={c.id} style={{ borderColor: 'var(--border)' }}>
              <LinhaChecklist checklist={c} agora={agora} />
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
