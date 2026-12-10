'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { useAcoesPendencia, useExecutarAcao, useMeusSetores } from '@/lib/hooks';
import { COR_ACAO, STATUS_PENDENCIA, dataHora, tempoDesde } from '@/lib/rotulos';

/** Faixa da parte quando a pendência foi separada (arquivo × estrutura). */
const PARTE: Partial<Record<PendenciaDetalhe['parte'], { titulo: string; icone: string; cor: string; dica: string }>> = {
  ARQUIVO: { titulo: 'Pendência do arquivo', icone: 'ri-file-warning-line', cor: 'var(--c-warn)', dica: 'resolve com o cliente' },
  ESTRUTURA: { titulo: 'Pendência da estrutura', icone: 'ri-ruler-2-line', cor: 'var(--accent)', dica: 'páginas, formato… × orçado — PCP/Comercial' },
};

/** motivo da conferência sem problema (igual ao da API): nada a separar */
const MOTIVO_SEM_PROBLEMA = 'Checklist concluído — conferir com o orçamento no ERP';
import type { AcaoFluxo, ChecklistDetalhe, PendenciaDetalhe } from '@/lib/types';
import NotifyClientButtons from '@/components/NotifyClientButtons';
import SepararPendencia from './SepararPendencia';
import RecadosCard from './RecadosCard';
import TransferirPendencia from './TransferirPendencia';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, Campo, Selo, cartaoStyle, inputClasse, inputStyle } from '@/components/ui/form';

/** Rótulo dos campos das ações mais comuns, para a linha do tempo. */
const ROTULO_DADO: Record<string, string> = {
  condicao: 'Condição',
  orcamentoNumero: 'Nº orçamento',
  orcamentoValor: 'Valor',
  arquivo: 'Arquivo',
  alterado: 'Alterado',
};

/** Pendência de um checklist: situação, botões de ação do setor e linha do tempo. */
export default function PainelPendencia({ pendencia, checklist }: { pendencia: PendenciaDetalhe; checklist: ChecklistDetalhe }) {
  const checklistId = checklist.id;
  const ativa = !['RESOLVIDA', 'CANCELADA'].includes(pendencia.status);
  const { data: acoes } = useAcoesPendencia(ativa ? pendencia.id : undefined, pendencia.atualizadaEm);
  const [escolhida, setEscolhida] = useState<AcaoFluxo | null>(null);
  const [separando, setSeparando] = useState(false);
  const [transferindo, setTransferindo] = useState(false);
  const { data: meusSetores } = useMeusSetores();
  // mesma regra de arrastar no quadro: quem executa no setor do card (não depende das ações do fluxo)
  const podeTransferir =
    ativa && pendencia.status !== 'EM_REVISAO' && !!meusSetores?.some((s) => s.id === pendencia.setorAtual.id && s.nivel === 'EXECUTAR');
  // mesma regra do quadro: pendência única com problema, para quem decide no setor
  const podeSeparar =
    ativa && pendencia.parte === 'GERAL' && pendencia.status !== 'EM_REVISAO' && !!acoes?.length && pendencia.motivo !== MOTIVO_SEM_PROBLEMA;

  return (
    <div className="rounded-lg overflow-hidden" style={cartaoStyle} data-testid="painel-pendencia" data-parte={pendencia.parte}>
      {PARTE[pendencia.parte] && (
        // separada: deixa claro de qual parte são as decisões abaixo
        <div
          className="px-3 py-2 text-[12px] font-bold uppercase tracking-wider flex items-center gap-1.5"
          style={{ background: `color-mix(in srgb, ${PARTE[pendencia.parte]!.cor} 15%, transparent)`, color: PARTE[pendencia.parte]!.cor }}
        >
          <i className={PARTE[pendencia.parte]!.icone} /> {PARTE[pendencia.parte]!.titulo}
          <span className="font-normal normal-case tracking-normal" style={{ color: 'var(--text-2)' }}>
            · {PARTE[pendencia.parte]!.dica}
          </span>
        </div>
      )}
      <div className="p-3 space-y-2" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Conferência e tramitação
          </span>
          <Selo rotulo={STATUS_PENDENCIA[pendencia.status]} />
        </div>
        {ativa && (
          <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
            Com <b style={{ color: 'var(--text-1)' }}>{pendencia.setorAtual.name}</b> · {tempoDesde(pendencia.atualizadaEm)}
          </p>
        )}
        <p className="text-[12px] p-2 rounded-md" style={{ background: 'var(--c-warn-dim)', color: 'var(--text-1)' }}>
          <i className="ri-error-warning-line" style={{ color: 'var(--c-warn)' }} /> {pendencia.motivo}
        </p>
        <RecadosCard pendencia={pendencia} checklistId={checklistId} />
        {ativa && (
          <NotifyClientButtons
            checklistId={checklistId}
            op={checklist.referencia}
            client={checklist.client}
            sections={[{ key: 'motivo', label: 'Pendência', text: pendencia.motivo }]}
          />
        )}

        {ativa && acoes && acoes.length > 0 && (
          <div className="pt-1 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>
              Decisão de {pendencia.setorAtual.name}
            </div>
            <div className="flex flex-col gap-1.5">
              {acoes.map((a) => {
                const cor = COR_ACAO[a.cor ?? 'accent'];
                return (
                  <button
                    key={a.id}
                    onClick={() => setEscolhida(a)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[12px] font-medium text-left"
                    style={{ background: `color-mix(in srgb, ${cor} 12%, transparent)`, color: cor, border: `1px solid color-mix(in srgb, ${cor} 35%, transparent)` }}
                  >
                    <span>{a.nome}</span>
                    {a.setorDestino && (
                      <span className="text-[11px] opacity-80">
                        <i className="ri-arrow-right-line" /> {a.setorDestino.name}
                      </span>
                    )}
                  </button>
                );
              })}
              {podeSeparar && (
                <button
                  type="button"
                  onClick={() => setSeparando(true)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[12px] font-medium text-left"
                  style={{ background: 'transparent', color: 'var(--text-2)', border: '1px dashed var(--border)' }}
                  title="Separar em duas pendências: arquivo (cliente) e estrutura (PCP/Comercial), cada uma para um setor"
                >
                  <span>
                    <i className="ri-git-branch-line" /> Separar arquivo e estrutura
                  </span>
                  <span className="text-[11px] opacity-80">2 pendências</span>
                </button>
              )}
            </div>
          </div>
        )}
        {podeTransferir && (
          <button
            type="button"
            onClick={() => setTransferindo(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[12px] font-medium text-left"
            style={{ background: 'transparent', color: 'var(--text-1)', border: '1px solid var(--border)' }}
            title="Passa o card para outro setor (o mesmo que arrastar no quadro)"
            data-testid="transferir-abrir"
          >
            <span>
              <i className="ri-arrow-left-right-line" /> Transferir para outro setor
            </span>
            <span className="text-[11px] opacity-80">escolher</span>
          </button>
        )}
        {ativa && !podeTransferir && acoes && acoes.length === 0 && pendencia.status !== 'EM_REVISAO' && (
          <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            Aguardando {pendencia.setorAtual.name} — você não tem ação neste setor.
          </p>
        )}
        {pendencia.status === 'EM_REVISAO' && (
          <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            {pendencia.setorAtual.name} está refazendo o checklist (rodada aberta ao lado).
          </p>
        )}
      </div>

      <LinhaDoTempo pendencia={pendencia} />

      {transferindo && (
        <TransferirPendencia
          pendencia={pendencia}
          checklistId={checklistId}
          setorPreenchimentoId={checklist.versao.modelo.setorPreenchimento?.id}
          onClose={() => setTransferindo(false)}
        />
      )}

      {separando && (
        <SepararPendencia pendencia={pendencia} checklistId={checklistId} referencia={checklist.referencia} onClose={() => setSeparando(false)} />
      )}

      {escolhida && (
        <ModalAcao acao={escolhida} pendencia={pendencia} checklistId={checklistId} onClose={() => setEscolhida(null)} />
      )}
    </div>
  );
}

function LinhaDoTempo({ pendencia }: { pendencia: PendenciaDetalhe }) {
  return (
    <ol className="p-3 space-y-3">
      {[...pendencia.tramitacoes].reverse().map((t, idx) => {
        const rotulo = STATUS_PENDENCIA[t.statusPara];
        return (
          <li key={t.id} className="flex gap-2.5">
            <span className="flex flex-col items-center">
              <span className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] shrink-0" style={{ background: `color-mix(in srgb, ${rotulo.cor} 15%, transparent)`, color: rotulo.cor }}>
                <i className={rotulo.icone} />
              </span>
              {idx < pendencia.tramitacoes.length - 1 && <span className="flex-1 w-px mt-1" style={{ background: 'var(--border)' }} />}
            </span>
            <div className="flex-1 min-w-0 pb-1">
              <div className="text-[12px] font-medium" style={{ color: 'var(--text-1)' }}>
                {t.descricao}
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
                {t.autorNome} · {dataHora(t.criadaEm)}
                {t.setorPara && t.setorPara.id !== t.setorDe?.id && (
                  <>
                    {' '}
                    · {t.setorDe?.name ?? '—'} <i className="ri-arrow-right-line" /> {t.setorPara.name}
                  </>
                )}
              </div>
              {t.comentario && (
                <p className="text-[11px] mt-1 px-2 py-1 rounded-md" style={{ background: 'var(--bg-2)', color: 'var(--text-2)' }}>
                  {t.comentario}
                </p>
              )}
              {t.dados && Object.keys(t.dados).length > 0 && (
                <p className="text-[11px] mt-1" style={{ color: 'var(--text-2)' }}>
                  {Object.entries(t.dados)
                    .map(([k, v]) => `${ROTULO_DADO[k] ?? k}: ${v}`)
                    .join(' · ')}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ModalAcao({ acao, pendencia, checklistId, onClose }: { acao: AcaoFluxo; pendencia: PendenciaDetalhe; checklistId: string; onClose: () => void }) {
  const executar = useExecutarAcao(checklistId);
  const [comentario, setComentario] = useState('');
  const [dados, setDados] = useState<Record<string, string>>({});

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    executar.mutate(
      { pendenciaId: pendencia.id, acaoId: acao.id, comentario: comentario || undefined, dados, versao: pendencia.atualizadaEm },
      {
        onSuccess: () => {
          toast.success(acao.setorDestino ? `Encaminhado para ${acao.setorDestino.name}` : 'Pendência atualizada');
          onClose();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível executar a ação'),
      },
    );
  }

  return (
    <Modal titulo={acao.nome} onClose={onClose} largura="max-w-md">
      <form onSubmit={confirmar} className="space-y-3">
        {acao.setorDestino && (
          <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
            A pendência vai para <b style={{ color: 'var(--text-1)' }}>{acao.setorDestino.name}</b>.
          </p>
        )}
        {acao.campos.map((c) => (
          <Campo key={c.chave} rotulo={`${c.rotulo}${c.obrigatorio ? ' *' : ''}`}>
            {c.tipo === 'selecao' ? (
              <select required={c.obrigatorio} value={dados[c.chave] ?? ''} onChange={(e) => setDados({ ...dados, [c.chave]: e.target.value })} className={inputClasse} style={inputStyle}>
                <option value="">Selecione...</option>
                {(c.opcoes ?? []).map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input
                required={c.obrigatorio}
                inputMode={c.tipo === 'numero' ? 'decimal' : undefined}
                value={dados[c.chave] ?? ''}
                onChange={(e) => setDados({ ...dados, [c.chave]: e.target.value })}
                className={inputClasse}
                style={inputStyle}
              />
            )}
          </Campo>
        ))}
        <Campo rotulo={`Comentário${acao.exigeComentario ? ' *' : ' (opcional)'}`}>
          <textarea
            required={acao.exigeComentario}
            rows={3}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            className={inputClasse}
            style={inputStyle}
            placeholder="Explique a decisão para o próximo setor"
          />
        </Campo>
        <div className="flex gap-2">
          <BotaoSecundario type="button" onClick={onClose} className="flex-1">
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={executar.isPending} className="flex-1">
            Confirmar
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}
