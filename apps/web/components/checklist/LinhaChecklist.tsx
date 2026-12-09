'use client';

import Link from 'next/link';
import { STATUS_CHECKLIST, STATUS_PENDENCIA, tempoDesde } from '@/lib/rotulos';
import type { ChecklistResumo } from '@/lib/types';
import { Selo } from '@/components/ui/form';
import SeloAprovacao from './SeloAprovacao';

/** Linha de checklist nas listas: nº, referência, cliente, modelo, situação e onde está. */
export default function LinhaChecklist({ checklist, agora }: { checklist: ChecklistResumo; agora: number }) {
  const pendencia = checklist.pendencias[0];
  const rodada = checklist.rodadas[0];
  const onde = pendencia
    ? // separada em arquivo e estrutura: pode estar em dois setores
      [...new Set(checklist.pendencias.map((p) => p.setorAtual.name))].join(' + ')
    : rodada && !rodada.concluidaEm
      ? rodada.setor.name
      : null;

  return (
    <Link
      href={`/checklists/${checklist.id}`}
      data-checklist={checklist.referencia}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:brightness-95"
      style={{ background: 'var(--bg-1)' }}
    >
      <span className="text-[11px] font-mono w-12 shrink-0" style={{ color: 'var(--text-3)' }}>
        #{checklist.numero}
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-medium truncate" style={{ color: 'var(--text-1)' }}>
          OP {checklist.referencia}
          <span style={{ color: 'var(--text-3)' }}> · {checklist.client.name}</span>
        </div>
        <div className="text-[11px] truncate" style={{ color: 'var(--text-3)' }}>
          {checklist.enderecoRede || '—'} · {checklist.versao.modelo.nome}
          {rodada && ` · rodada ${rodada.numero}`}
          {rodada && !rodada.concluidaEm && (rodada.responsavel ? ` · com ${rodada.responsavel.name}` : ' · aguardando operador')}
        </div>
      </div>
      {onde && (
        <span className="text-[11px] shrink-0 hidden md:inline" style={{ color: 'var(--text-2)' }}>
          <i className="ri-map-pin-2-line" /> {onde} · {tempoDesde(checklist.atualizadoEm, agora)}
        </span>
      )}
      <SeloAprovacao resumo={checklist} />
      {pendencia ? <Selo rotulo={STATUS_PENDENCIA[pendencia.status]} /> : <Selo rotulo={STATUS_CHECKLIST[checklist.status]} />}
    </Link>
  );
}
