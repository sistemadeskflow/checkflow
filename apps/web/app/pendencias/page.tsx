'use client';

import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Selo } from '@/components/ui/form';
import { usePendencias, useSectors } from '@/lib/hooks';
import { useAgora } from '@/lib/useAgora';
import { STATUS_PENDENCIA, tempoDesde } from '@/lib/rotulos';

/** Quadro: uma coluna por setor com as pendências que estão com ele (tempo real). */
export default function PendenciasPage() {
  const { data: pendencias, isLoading } = usePendencias();
  const { data: setores } = useSectors();
  const agora = useAgora();

  return (
    <AppShell title="Conferência por setor">
      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
      <div className="flex gap-3 overflow-x-auto pb-2 h-full items-start">
        {setores?.map((s) => {
          const doSetor = pendencias?.filter((p) => p.setorAtual.id === s.id) ?? [];
          return (
            <section key={s.id} data-coluna-setor={s.name} className="w-80 shrink-0 rounded-lg flex flex-col max-h-full" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
              <header className="flex items-center justify-between px-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }}>
                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
                  {s.name}
                </span>
                <span className="text-[11px] px-1.5 rounded-full" style={{ background: doSetor.length ? 'var(--c-warn-dim)' : 'var(--bg-2)', color: doSetor.length ? 'var(--c-warn)' : 'var(--text-3)' }}>
                  {doSetor.length}
                </span>
              </header>
              <div className="p-2 space-y-2 overflow-y-auto">
                {doSetor.length === 0 && (
                  <p className="text-[11px] text-center py-4" style={{ color: 'var(--text-3)' }}>
                    Nada pendente
                  </p>
                )}
                {doSetor.map((p) => (
                  <Link key={p.id} href={`/checklists/${p.checklistId}`} className="block p-2.5 rounded-md" style={{ background: 'var(--bg-2)', border: '1px solid var(--border-subtle)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium truncate" style={{ color: 'var(--text-1)' }}>
                        OP {p.checklist.referencia}
                      </span>
                      <span className="text-[10px] shrink-0" style={{ color: 'var(--text-3)' }}>
                        {tempoDesde(p.atualizadaEm, agora)}
                      </span>
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                      {p.checklist.client.name}
                    </div>
                    <p className="text-[11px] mt-1 line-clamp-3" style={{ color: 'var(--text-2)' }}>
                      {p.motivo}
                    </p>
                    <div className="mt-1.5">
                      <Selo rotulo={STATUS_PENDENCIA[p.status]} pequeno />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
