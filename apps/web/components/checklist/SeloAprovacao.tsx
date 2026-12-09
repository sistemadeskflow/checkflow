'use client';

import { ESTADO, estadoDoResumo, type ResumoAprovacao } from '@/lib/aprovacao';

/** Selo da aprovação do cliente nas listas (some enquanto ninguém registrou nada). */
export default function SeloAprovacao({ resumo }: { resumo: ResumoAprovacao }) {
  const estado = estadoDoResumo(resumo);
  if (estado === 'SEM_APROVACAO') return null;
  const e = ESTADO[estado];
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
      style={{ color: e.cor, border: `1px solid ${e.cor}` }}
      title={e.rotulo}
      data-aprovacao={estado}
    >
      <i className={e.icone} /> {estado === 'APROVADO' ? 'Cliente aprovou' : e.rotulo}
    </span>
  );
}
