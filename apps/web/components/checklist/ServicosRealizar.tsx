'use client';

import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMasterData, useServicoRealizado } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import type { ChecklistDetalhe } from '@/lib/types';

const erro = (e: unknown, padrao: string) => toast.error(e instanceof ApiError ? e.message : padrao);

/**
 * "O que realizar" com caixinha: ticar grava quando e quem fez (prova montada, InSite…).
 * Marca quem executa num setor liberado em Configurações › Setores; desmarca quem marcou ou a gestão.
 */
export default function ServicosRealizar({ checklist }: { checklist: ChecklistDetalhe }) {
  const { user } = useAuth();
  const { data: itens } = useMasterData('SERVICO');
  const { marcar, desmarcar } = useServicoRealizado(checklist.id);
  const nomes = new Map((itens ?? []).map((i) => [i.id, i.name]));
  const feitos = new Map((checklist.servicosRealizados ?? []).map((f) => [f.servicoId, f]));
  const gestao = user?.role === 'ADMIN' || user?.role === 'GESTOR';
  const ativa = checklist.status !== 'CANCELADO';
  const ids = checklist.servicosIds.filter((id) => nomes.has(id) || feitos.has(id));
  const ocupado = marcar.isPending || desmarcar.isPending;

  if (!ids.length) {
    return (
      <span className="text-[12px]" style={{ color: 'var(--text-3)' }}>
        nada definido na recepção
      </span>
    );
  }
  const total = ids.length;
  const prontos = ids.filter((id) => feitos.has(id)).length;

  return (
    <div className="space-y-1 min-w-0" data-testid="servicos-realizar">
      {ids.map((id) => {
        const f = feitos.get(id);
        const nome = nomes.get(id) ?? f?.servicoNome ?? 'Serviço';
        const podeMarcar = ativa && !f && !!checklist.podeMarcarServicos;
        const podeDesmarcar = ativa && !!f && (gestao || f.feitoPorId === user?.id);
        const clicavel = podeMarcar || podeDesmarcar;
        return (
          <label
            key={id}
            className={`flex items-start gap-2 px-2 py-1.5 rounded-md text-[12px] ${clicavel ? 'cursor-pointer' : ''}`}
            style={{ background: f ? 'color-mix(in srgb, var(--c-success) 10%, transparent)' : 'var(--bg-0)' }}
            title={
              f
                ? podeDesmarcar
                  ? 'Clique para desmarcar (foi marcado por engano)'
                  : `Marcado por ${f.feitoPorNome}`
                : podeMarcar
                  ? 'Marcar como realizado agora'
                  : 'Só os setores liberados em Configurações › Setores marcam'
            }
            data-testid={`servico-${nome}`}
          >
            <input
              type="checkbox"
              className="mt-0.5"
              checked={!!f}
              disabled={!clicavel || ocupado}
              onChange={() => {
                if (f) {
                  if (!confirm(`Desmarcar "${nome}"? A marca de ${f.feitoPorNome} sai (fica na auditoria).`)) return;
                  desmarcar.mutate(id, { onError: (e) => erro(e, 'Erro ao desmarcar') });
                } else {
                  marcar.mutate(
                    { servicoId: id },
                    { onSuccess: () => toast.success(`${nome} realizado`), onError: (e) => erro(e, 'Erro ao marcar') },
                  );
                }
              }}
            />
            <span className="min-w-0">
              <span className="font-medium" style={{ color: f ? 'var(--c-success)' : 'var(--text-1)' }}>
                {nome}
              </span>
              {f ? (
                <span className="block text-[11px]" style={{ color: 'var(--text-2)' }}>
                  <i className="ri-check-double-line" /> {f.feitoPorNome} · {dataHora(f.feitoEm)}
                  {f.observacao && ` — ${f.observacao}`}
                </span>
              ) : (
                <span className="block text-[11px]" style={{ color: 'var(--text-3)' }}>
                  a fazer
                </span>
              )}
            </span>
          </label>
        );
      })}
      <div className="text-[11px] pt-0.5" style={{ color: prontos === total ? 'var(--c-success)' : 'var(--text-3)' }}>
        {prontos === total ? (
          <>
            <i className="ri-checkbox-circle-fill" /> Tudo realizado
          </>
        ) : (
          `${prontos} de ${total} realizado(s)`
        )}
      </div>
    </div>
  );
}
