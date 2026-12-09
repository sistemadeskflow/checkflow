'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import EnderecoRede from '@/components/checklist/EnderecoRede';
import ServicosOp from '@/components/checklist/ServicosOp';
import { Vazio } from '@/components/ui/form';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAssumir, useFila } from '@/lib/hooks';
import { useAgora } from '@/lib/useAgora';
import { tempoDesde } from '@/lib/rotulos';
import type { ItemFila } from '@/lib/types';

type Filtro = 'disponiveis' | 'meus' | 'todos';

/** Fila de preenchimento: OPs abertas pela recepção (e revisões pedidas) aguardando um
 * operador. Assumir reserva a OP para quem clicou e abre o checklist. */
export default function FilaPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { data: fila, isLoading } = useFila();
  const assumir = useAssumir();
  const agora = useAgora();
  const [filtro, setFiltro] = useState<Filtro>('disponiveis');

  const disponiveis = fila?.filter((r) => !r.responsavel) ?? [];
  const meus = fila?.filter((r) => r.responsavel?.id === user?.id) ?? [];
  const lista = filtro === 'disponiveis' ? disponiveis : filtro === 'meus' ? meus : (fila ?? []);

  function pegar(r: ItemFila) {
    assumir.mutate(
      { id: r.checklistId },
      {
        onSuccess: () => router.push(`/checklists/${r.checklistId}?preencher=1`),
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível assumir'),
      },
    );
  }

  const aba = (valor: Filtro, texto: string, total: number) => (
    <button
      key={valor}
      onClick={() => setFiltro(valor)}
      className="px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5"
      style={{
        background: filtro === valor ? 'var(--accent-dim)' : 'var(--bg-1)',
        color: filtro === valor ? 'var(--accent)' : 'var(--text-2)',
        border: `1px solid ${filtro === valor ? 'var(--accent)' : 'var(--border)'}`,
      }}
    >
      {texto}
      <span className="text-[10px] px-1.5 rounded-full" style={{ background: 'var(--bg-2)' }}>
        {total}
      </span>
    </button>
  );

  return (
    <AppShell title="Fila de checklists">
      <div className="flex gap-1.5 mb-3">
        {aba('disponiveis', 'Disponíveis', disponiveis.length)}
        {aba('meus', 'Comigo', meus.length)}
        {aba('todos', 'Todos', fila?.length ?? 0)}
      </div>

      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando...</p>}
      {fila && lista.length === 0 && (
        <Vazio icone="ri-cup-line" texto={filtro === 'disponiveis' ? 'Nenhuma OP aguardando operador' : 'Nada aqui'} />
      )}

      <div className="space-y-2">
        {lista.map((r) => {
          const minha = r.responsavel?.id === user?.id;
          return (
            <div key={r.id} data-fila={r.checklist.referencia} className="p-3 rounded-lg flex items-center gap-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Link href={`/checklists/${r.checklistId}`} className="text-[14px] font-semibold" style={{ color: 'var(--text-1)' }}>
                    OP {r.checklist.referencia}
                  </Link>
                  <span className="text-[12px]" style={{ color: 'var(--text-2)' }}>
                    {r.checklist.client.name}
                  </span>
                  {r.numero > 1 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--c-warn-dim)', color: 'var(--c-warn)' }}>
                      <i className="ri-refresh-line" /> revisão {r.numero}
                    </span>
                  )}
                  <ServicosOp ids={r.checklist.servicosIds} feitos={r.checklist.servicosRealizados} pequeno />
                </div>
                <div className="mt-0.5">
                  <EnderecoRede caminho={r.checklist.enderecoRede} pequeno />
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-3)' }}>
                  {r.checklist.versao.modelo.nome} · {r.setor.name} · na fila {tempoDesde(r.iniciadaEm, agora)}
                  {r.numero > 1 && r.motivo && ` · ${r.motivo}`}
                </div>
              </div>
              <div className="shrink-0 text-right">
                {!r.responsavel ? (
                  <button
                    onClick={() => pegar(r)}
                    disabled={assumir.isPending}
                    className="px-4 py-2 rounded-md text-[12px] font-semibold flex items-center gap-1.5"
                    style={{ background: 'var(--accent)', color: '#00131c' }}
                  >
                    <i className="ri-hand-coin-line" /> Assumir
                  </button>
                ) : minha ? (
                  <Link
                    href={`/checklists/${r.checklistId}?preencher=1`}
                    className="px-4 py-2 rounded-md text-[12px] font-semibold flex items-center gap-1.5"
                    style={{ background: 'var(--accent)', color: '#00131c' }}
                  >
                    <i className="ri-edit-2-line" /> Preencher
                  </Link>
                ) : (
                  <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--text-3)' }}>
                    <i className="ri-user-line" /> com {r.responsavel.name}
                    {r.assumidaEm && ` · ${tempoDesde(r.assumidaEm, agora)}`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
