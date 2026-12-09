'use client';

import { useMasterData } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import type { ServicoFeito } from '@/lib/types';

/**
 * "O que realizar" da OP (prova Epson, prova montada, InSite…) em etiquetas — definido na
 * recepção a partir do Banco Mestre › Serviços / Provas. Os já feitos ficam verdes com ✓.
 */
export default function ServicosOp({
  ids,
  feitos,
  pequeno,
  vazio,
}: {
  ids: string[];
  feitos?: ServicoFeito[];
  pequeno?: boolean;
  vazio?: React.ReactNode;
}) {
  const { data: itens } = useMasterData('SERVICO');
  const nomes = new Map((itens ?? []).map((i) => [i.id, i.name]));
  const feito = new Map((feitos ?? []).map((f) => [f.servicoId, f]));
  // item removido do Banco Mestre depois: some da lista em vez de mostrar um id
  const escolhidos = ids.filter((id) => nomes.has(id));
  if (!escolhidos.length) return <>{vazio ?? null}</>;
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid="servicos-op">
      {escolhidos.map((id) => {
        const f = feito.get(id);
        return (
          <span
            key={id}
            className={`${pequeno ? 'text-[10px] px-1.5' : 'text-[11px] px-2'} py-0.5 rounded-full font-medium inline-flex items-center gap-1`}
            style={f ? { background: 'color-mix(in srgb, var(--c-success) 14%, transparent)', color: 'var(--c-success)' } : { background: 'var(--c-warn-dim)', color: 'var(--c-warn)' }}
            title={f ? `Feito por ${f.feitoPorNome} em ${dataHora(f.feitoEm)}` : 'A fazer'}
            data-feito={f ? 'sim' : 'nao'}
          >
            <i className={f ? 'ri-checkbox-circle-fill' : 'ri-task-line'} /> {nomes.get(id)}
          </span>
        );
      })}
    </span>
  );
}
