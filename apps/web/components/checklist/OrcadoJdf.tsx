'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { useBuscarOrcado, useMasterData, useOrcado } from '@/lib/hooks';
import { compararComFicha, ENCADERNACAO_JDF, opFsc, type LinhaComparacao, type Situacao } from '@/lib/orcado';
import { dataHora } from '@/lib/rotulos';
import type { FichaEdicao } from './FichaTecnicaForm';

/** Pasta padrão onde o Metrics grava os JDF do orçamento (Configurações › Geral pode trocar). */
export const PASTA_JDF = '\\\\metrics01\\Metrics\\RunningVersion\\Server\\bin\\JDF';

const SITUACAO: Record<Situacao, { icone: string; cor: string; rotulo: string }> = {
  OK: { icone: 'ri-checkbox-circle-fill', cor: 'var(--c-ok)', rotulo: 'confere' },
  DIVERGE: { icone: 'ri-error-warning-fill', cor: 'var(--c-err)', rotulo: 'diverge' },
  FALTA: { icone: 'ri-question-fill', cor: 'var(--c-warn)', rotulo: 'falta na ficha' },
  INFO: { icone: 'ri-information-line', cor: 'var(--text-3)', rotulo: 'informativo' },
};

/** Orçado (JDF) × ficha ao vivo — a mesma comparação do quadro vai junto na conclusão. */
export function useComparacaoOrcado(checklistId: string, clienteNome: string, ficha: FichaEdicao | null) {
  const { data } = useOrcado(checklistId);
  const { data: master = [] } = useMasterData();
  const nomes = useMemo(() => new Map(master.map((m) => [m.id, m.name])), [master]);
  const orcado = data?.orcado ?? null;
  const linhas = useMemo(() => (orcado ? compararComFicha(orcado, ficha, clienteNome, nomes) : []), [orcado, ficha, clienteNome, nomes]);
  return { data, orcado, linhas };
}

/** "Total de páginas: orçado 40 × ficha 44" — o que diverge vira problema de estrutura na pendência. */
export const textoDivergencia = (l: LinhaComparacao) => `${l.campo}: orçado ${l.orcado} × ficha ${l.ficha}`;

/**
 * Orçado × ficha: busca o JDF da OP no Metrics e compara, ao vivo, com a ficha técnica
 * (a que está sendo editada no preenchimento, ou a salva na tela da OP).
 */
export default function OrcadoJdf({ checklistId, clienteNome, ficha }: { checklistId: string; clienteNome: string; ficha: FichaEdicao | null }) {
  const { data, orcado, linhas } = useComparacaoOrcado(checklistId, clienteNome, ficha);
  const buscar = useBuscarOrcado(checklistId);
  const [aberto, setAberto] = useState(true);
  const divergencias = linhas.filter((l) => l.situacao === 'DIVERGE').length;
  const faltas = linhas.filter((l) => l.situacao === 'FALTA').length;

  function buscarNoMetrics() {
    buscar.mutate(undefined, {
      onSuccess: () => toast.success('Orçado atualizado a partir do JDF do Metrics'),
      onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao ler o JDF'),
    });
  }

  return (
    <div className="rounded-lg" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }} data-testid="orcado-jdf">
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 flex-wrap">
        <button type="button" onClick={() => setAberto(!aberto)} className="min-w-0 text-left" disabled={!orcado}>
          <div className="text-[12px] font-semibold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-1)' }}>
            <i className="ri-file-code-line" style={{ color: 'var(--accent)' }} /> Orçado × Ficha
            {orcado && (
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{ background: divergencias ? 'var(--c-err-dim)' : 'var(--accent-dim)', color: divergencias ? 'var(--c-err)' : 'var(--accent)' }}
                data-testid="orcado-resumo"
              >
                {divergencias ? `${divergencias} divergência${divergencias > 1 ? 's' : ''}` : 'sem divergências'}
                {faltas > 0 && ` · ${faltas} a preencher`}
              </span>
            )}
            {orcado && <i className={aberto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} style={{ color: 'var(--text-3)' }} />}
          </div>
          <div className="text-[10px] truncate" style={{ color: 'var(--text-3)' }} title={data?.pasta}>
            {orcado
              ? `JDF gerado ${orcado.geradoEm ? dataHora(orcado.geradoEm) : '—'} · lido ${data?.lidoEm ? dataHora(data.lidoEm) : '—'}`
              : `Ainda não buscado · ${data?.pasta ?? PASTA_JDF}`}
          </div>
        </button>
        <button
          type="button"
          onClick={buscarNoMetrics}
          disabled={buscar.isPending}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium shrink-0 disabled:opacity-50"
          style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}
        >
          <i className={buscar.isPending ? 'ri-loader-4-line animate-spin' : 'ri-download-cloud-2-line'} /> {orcado ? 'Atualizar do Metrics' : 'Buscar no Metrics'}
        </button>
      </div>

      {/* FSC em destaque (sempre visível): o Metrics só informa no nome do trabalho */}
      {orcado &&
        (opFsc(orcado) ? (
          <div
            className="mx-3 mb-2.5 px-3 py-2 rounded-md flex items-center gap-2 text-[13px]"
            // verde FSC (o --c-ok do tema é azul)
            style={{ background: 'color-mix(in srgb, var(--c-success) 12%, transparent)', border: '2px solid var(--c-success)', color: 'var(--c-success)' }}
            data-testid="op-fsc"
            data-fsc="sim"
          >
            <i className="ri-plant-fill text-[20px]" />
            <span>
              <b className="text-[14px] tracking-wide">OP FSC</b>
              <span style={{ color: 'var(--text-2)' }}> — trabalho certificado: conferir papel FSC e aplicação do selo/logo FSC.</span>
            </span>
          </div>
        ) : (
          <div
            className="mx-3 mb-2.5 px-3 py-1.5 rounded-md flex items-center gap-2 text-[12px]"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-2)' }}
            data-testid="op-fsc"
            data-fsc="nao"
          >
            <i className="ri-plant-line text-[16px]" style={{ color: 'var(--text-3)' }} />
            <span>
              <b>OP não é FSC</b> — o trabalho não está como FSC no Metrics; não aplicar selo FSC.
            </span>
          </div>
        ))}

      {orcado && aberto && (
        <div className="px-3 pb-3 space-y-2">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
            {[
              ['Trabalho', orcado.trabalho],
              ['Tiragem', orcado.tiragem?.toLocaleString('pt-BR')],
              ['Prazo', orcado.prazo ? dataHora(orcado.prazo) : null],
              ['Lombada', orcado.lombadaMm ? `${orcado.lombadaMm.toLocaleString('pt-BR')} mm` : null],
              ['Encadernação', orcado.encadernacao ? (ENCADERNACAO_JDF[orcado.encadernacao] ?? orcado.encadernacao) : null],
              ['Contato', orcado.contato ? [orcado.contato.nome, orcado.contato.telefone].filter(Boolean).join(' · ') : null],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="min-w-0">
                <div className="text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>
                  {rotulo}
                </div>
                <div className="truncate" style={{ color: 'var(--text-1)' }} title={valor ?? ''}>
                  {valor || '—'}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-md" style={{ border: '1px solid var(--border)' }}>
            <table className="w-full text-[11px]">
              <thead>
                <tr style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
                  <th className="text-left px-2 py-1.5 font-semibold">Campo</th>
                  <th className="text-left px-2 py-1.5 font-semibold">Orçado (Metrics)</th>
                  <th className="text-left px-2 py-1.5 font-semibold">Ficha</th>
                  <th className="px-2 py-1.5 w-6" />
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const s = SITUACAO[l.situacao];
                  return (
                    <tr
                      key={l.campo}
                      data-comparacao={l.campo}
                      data-situacao={l.situacao}
                      style={{ borderTop: '1px solid var(--border)', background: l.situacao === 'DIVERGE' ? 'var(--c-err-dim)' : undefined }}
                    >
                      <td className="px-2 py-1.5 font-medium" style={{ color: 'var(--text-1)' }}>
                        {l.campo}
                      </td>
                      <td className="px-2 py-1.5" style={{ color: 'var(--text-2)' }}>
                        {l.orcado}
                      </td>
                      <td className="px-2 py-1.5" style={{ color: 'var(--text-2)' }}>
                        {l.ficha}
                      </td>
                      <td className="px-2 py-1.5 text-center" title={s.rotulo}>
                        <i className={s.icone} style={{ color: s.cor }} aria-label={s.rotulo} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[10px]" style={{ color: 'var(--text-3)' }}>
            Hot stamping, relevo, faca especial e laminação não vêm no JDF do Metrics — confira no ERP.
          </p>
        </div>
      )}
    </div>
  );
}
