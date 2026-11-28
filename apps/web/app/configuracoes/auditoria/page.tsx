'use client';

import { useState } from 'react';
import AppShell from '@/components/AppShell';
import { inputStyle } from '@/components/ui/form';
import { useAuditLog } from '@/lib/hooks';
import type { AuditLogEntry } from '@/lib/types';

const ACOES: Record<string, { texto: string; icone: string; cor: string }> = {
  CHECKLIST_CREATED: { texto: 'Checklist criado', icone: 'ri-add-circle-line', cor: 'var(--accent)' },
  RODADA_CONCLUIDA: { texto: 'Rodada concluída', icone: 'ri-check-double-line', cor: 'var(--accent)' },
  PENDENCIA_ACAO: { texto: 'Ação em pendência', icone: 'ri-git-branch-line', cor: 'var(--c-warn)' },
  MODELO_CREATED: { texto: 'Modelo criado', icone: 'ri-file-add-line', cor: 'var(--accent)' },
  MODELO_UPDATED: { texto: 'Modelo alterado', icone: 'ri-file-edit-line', cor: 'var(--c-warn)' },
  MODELO_DELETED: { texto: 'Modelo excluído', icone: 'ri-delete-bin-line', cor: 'var(--c-err)' },
  ACAO_FLUXO_CREATED: { texto: 'Ação de fluxo criada', icone: 'ri-git-branch-line', cor: 'var(--accent)' },
  ACAO_FLUXO_UPDATED: { texto: 'Ação de fluxo alterada', icone: 'ri-git-branch-line', cor: 'var(--c-warn)' },
  ACAO_FLUXO_DELETED: { texto: 'Ação de fluxo excluída', icone: 'ri-delete-bin-line', cor: 'var(--c-err)' },
  USER_CREATED: { texto: 'Usuário criado', icone: 'ri-user-add-line', cor: 'var(--accent)' },
  USER_UPDATED: { texto: 'Usuário alterado', icone: 'ri-user-settings-line', cor: 'var(--c-warn)' },
  USER_DEACTIVATED: { texto: 'Usuário desativado', icone: 'ri-user-unfollow-line', cor: 'var(--c-err)' },
  USER_REACTIVATED: { texto: 'Usuário reativado', icone: 'ri-user-follow-line', cor: 'var(--accent)' },
  USER_PASSWORD_RESET: { texto: 'Senha redefinida', icone: 'ri-key-2-line', cor: 'var(--c-warn)' },
  USER_PASSWORD_CHANGED: { texto: 'Senha trocada', icone: 'ri-key-2-line', cor: 'var(--text-2)' },
  USER_SECTOR_ACCESS_UPDATED: { texto: 'Acessos a setores alterados', icone: 'ri-building-2-line', cor: 'var(--c-warn)' },
  SECTOR_DELETED: { texto: 'Setor excluído', icone: 'ri-delete-bin-line', cor: 'var(--c-err)' },
};

function descrever(entry: AuditLogEntry) {
  const meta = ACOES[entry.action] ?? { texto: entry.action, icone: 'ri-history-line', cor: 'var(--text-2)' };
  const s = entry.entitySnapshot ?? {};
  const partes = [s.code, s.name, s.email, s.note && `"${s.note}"`].filter((p) => typeof p === 'string' && p) as string[];
  return { ...meta, detalhe: partes.join(' — ') };
}

const PAGE_SIZE = 30;

export default function AuditoriaPage() {
  const [page, setPage] = useState(0);
  const [q, setQ] = useState('');
  const { data, isLoading } = useAuditLog({ skip: page * PAGE_SIZE, take: PAGE_SIZE, q: q || undefined });
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <AppShell title="Auditoria">
      <p className="text-[12px] mb-4" style={{ color: 'var(--text-3)' }}>
        Quem fez o quê e quando — o registro permanece mesmo se o usuário ou o item for excluído.
      </p>
      <div className="relative mb-3">
        <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-[13px]" style={{ color: 'var(--text-3)' }} />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          placeholder="Buscar por pessoa, ação, checklist…"
          className="w-full pl-9 pr-3 py-2 rounded-md text-[13px] outline-none"
          style={inputStyle}
        />
      </div>

      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
      {!isLoading && (!data || data.items.length === 0) && (
        <p className="text-[13px]" style={{ color: 'var(--text-3)' }}>
          {q ? 'Nada encontrado para a busca' : 'Nenhum registro ainda'}
        </p>
      )}

      <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)' }}>
        {data?.items.map((entry, idx) => {
          const { texto, icone, cor, detalhe } = descrever(entry);
          return (
            <div key={entry.id} className="flex items-start gap-3 px-4 py-3" style={{ background: 'var(--bg-1)', borderTop: idx > 0 ? '1px solid var(--border)' : undefined }}>
              <span className="w-7 h-7 shrink-0 rounded-md flex items-center justify-center text-[13px]" style={{ background: `color-mix(in srgb, ${cor} 15%, transparent)`, color: cor }}>
                <i className={icone} />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-1)' }}>
                    {texto}
                  </span>
                  <span className="text-[11px] shrink-0" style={{ color: 'var(--text-3)' }}>
                    {new Date(entry.createdAt).toLocaleString('pt-BR')}
                  </span>
                </div>
                {detalhe && (
                  <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-2)' }}>
                    {detalhe}
                  </p>
                )}
                <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
                  por {entry.actorName}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-between mt-3 text-[12px]" style={{ color: 'var(--text-2)' }}>
          <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="px-2.5 py-1 rounded-md disabled:opacity-40" style={{ border: '1px solid var(--border)' }}>
            <i className="ri-arrow-left-s-line" /> Anterior
          </button>
          <span>
            Página {page + 1} de {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className="px-2.5 py-1 rounded-md disabled:opacity-40"
            style={{ border: '1px solid var(--border)' }}
          >
            Próxima <i className="ri-arrow-right-s-line" />
          </button>
        </div>
      )}
    </AppShell>
  );
}
