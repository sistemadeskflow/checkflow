'use client';

import { useMasterData } from '@/lib/hooks';

/**
 * "O que realizar" da OP (prova Epson, prova montada, InSite…) em etiquetas — definido na
 * recepção a partir do Banco Mestre › Serviços / Provas.
 */
export default function ServicosOp({ ids, pequeno, vazio }: { ids: string[]; pequeno?: boolean; vazio?: React.ReactNode }) {
  const { data: itens } = useMasterData('SERVICO');
  const nomes = new Map((itens ?? []).map((i) => [i.id, i.name]));
  // item removido do Banco Mestre depois: some da lista em vez de mostrar um id
  const escolhidos = ids.map((id) => nomes.get(id)).filter((n): n is string => !!n);
  if (!escolhidos.length) return <>{vazio ?? null}</>;
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid="servicos-op">
      {escolhidos.map((nome) => (
        <span
          key={nome}
          className={`${pequeno ? 'text-[10px] px-1.5' : 'text-[11px] px-2'} py-0.5 rounded-full font-medium inline-flex items-center gap-1`}
          style={{ background: 'var(--c-warn-dim)', color: 'var(--c-warn)' }}
        >
          <i className="ri-task-line" /> {nome}
        </span>
      ))}
    </span>
  );
}
