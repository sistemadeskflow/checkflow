'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import Modal from '@/components/ui/Modal';
import RegistrarAlteracao from '@/components/alteracoes/RegistrarAlteracao';
import SepararPendencia from '@/components/pendencia/SepararPendencia';
import SeloAprovacao from '@/components/checklist/SeloAprovacao';
import { COR_RECADO } from '@/components/pendencia/RecadosCard';
import { BotaoPrimario, BotaoSecundario, Selo, inputClasse, inputStyle } from '@/components/ui/form';
import { useAvisoCliente, useMeusSetores, useMoverPendencia, usePendencias, useSectors, useSettings } from '@/lib/hooks';
import { useAgora } from '@/lib/useAgora';
import { STATUS_PENDENCIA, dataHora, tempoDesde } from '@/lib/rotulos';
import { CANAL_AVISO, COR_AVISO, estadoAviso, HORAS_ALERTA_PADRAO, type EstadoAviso } from '@/lib/aviso-cliente';
import type { CanalAviso, PartePendencia, PendenciaResumo, SetorRef } from '@/lib/types';

/** Selo da parte quando a pendência foi separada (arquivo × estrutura). */
const PARTE: Partial<Record<PartePendencia, { rotulo: string; icone: string; cor: string }>> = {
  ARQUIVO: { rotulo: 'Arquivo', icone: 'ri-file-warning-line', cor: 'var(--c-warn)' },
  ESTRUTURA: { rotulo: 'Estrutura', icone: 'ri-ruler-2-line', cor: 'var(--accent)' },
};

/** Botão dentro do card (que é um link para a OP): age sem abrir a OP. */
const semAbrir = (fn: () => void) => (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
  fn();
};

/** "Avisar o cliente · há 5 h  [Cliente avisado]" ou "Cliente avisado · Ana · telefone · há 20 min  desfazer". */
function LinhaAviso({
  pendencia: p,
  estado,
  agora,
  pode,
  onAvisar,
  onDesfazer,
}: {
  pendencia: PendenciaResumo;
  /** null = card sem problema marcado — mesmo assim quem atende pode registrar que avisou */
  estado: EstadoAviso | null;
  agora: number;
  pode: boolean;
  onAvisar: () => void;
  onDesfazer: () => void;
}) {
  if (!estado) {
    if (!pode) return null;
    return (
      <div className="mt-1.5 flex justify-end" data-testid="linha-aviso">
        <button
          type="button"
          onClick={semAbrir(onAvisar)}
          className="px-2 py-0.5 rounded-md text-[11px] font-medium"
          style={{ color: 'var(--c-success)', border: '1px solid var(--c-success)', background: 'transparent' }}
          title="Registrar que o cliente foi avisado (ligação, e-mail…)"
        >
          <i className="ri-phone-line" /> Marcar como avisado
        </button>
      </div>
    );
  }
  const cor = COR_AVISO[estado];
  if (estado === 'AVISADO') {
    const canal = p.clienteAvisadoCanal ? CANAL_AVISO[p.clienteAvisadoCanal].frase : null;
    return (
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]" data-testid="linha-aviso">
        <span className="min-w-0" style={{ color: cor }} title={p.clienteAvisadoObs ?? undefined}>
          <i className="ri-checkbox-circle-fill" /> Cliente avisado · {[p.clienteAvisadoPor, canal, tempoDesde(p.clienteAvisadoEm!, agora)].filter(Boolean).join(' · ')}
          {p.clienteAvisadoObs && <i className="ri-chat-1-line ml-1" style={{ color: 'var(--text-3)' }} />}
        </span>
        {pode && (
          <button type="button" onClick={semAbrir(onDesfazer)} className="shrink-0 underline text-[10px]" style={{ color: 'var(--text-3)' }}>
            desfazer
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]" data-testid="linha-aviso">
      <span className="font-semibold" style={{ color: cor }}>
        <i className={estado === 'ATRASADO' ? 'ri-alarm-warning-fill' : 'ri-error-warning-fill'} /> Avisar o cliente
        <span className="font-normal"> · {tempoDesde(p.avisarClienteDesde!, agora)}</span>
      </span>
      {pode && (
        <button
          type="button"
          onClick={semAbrir(onAvisar)}
          className="shrink-0 px-2 py-0.5 rounded-md font-medium"
          style={{ color: 'var(--c-success)', border: '1px solid var(--c-success)', background: 'transparent' }}
          title="Registrar que o cliente foi avisado (ligação, e-mail…)"
        >
          <i className="ri-phone-line" /> Marcar como avisado
        </button>
      )}
    </div>
  );
}

/**
 * Quadro: uma coluna por setor com as pendências que estão com ele (tempo real).
 * Arrastar um cartão para outra coluna repassa a pendência para aquele setor (fica "Aguardando
 * decisão" lá). Só arrasta quem executa no setor em que a pendência está.
 */
export default function PendenciasPage() {
  const { data: pendencias, isLoading } = usePendencias();
  const { data: setores } = useSectors();
  const { data: meusSetores } = useMeusSetores();
  const mover = useMoverPendencia();
  const agora = useAgora();

  const executo = useMemo(() => new Set(meusSetores?.filter((s) => s.nivel === 'EXECUTAR').map((s) => s.id)), [meusSetores]);
  // "Marcar como avisado" só nos setores que falam com o cliente (Configurações › Setores — ex. Recepção, Pré-impressão)
  const avisaCliente = useMemo(() => new Set(setores?.filter((s) => s.avisaCliente).map((s) => s.id)), [setores]);
  const podeAvisar = (setorId: string) => executo.has(setorId) && avisaCliente.has(setorId);
  const [arrastando, setArrastando] = useState<PendenciaResumo | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [repasse, setRepasse] = useState<{ pendencia: PendenciaResumo; setor: SetorRef } | null>(null);
  const [comentario, setComentario] = useState('');
  const [avisarNoRepasse, setAvisarNoRepasse] = useState(false);
  const [chegouArquivo, setChegouArquivo] = useState<{ pendencia: PendenciaResumo; setor: SetorRef } | null>(null);
  const [separando, setSeparando] = useState<PendenciaResumo | null>(null);

  /** REV registrada: o card segue para a pré com o nº da revisão no comentário. */
  function alteracaoRegistrada(rev: { numero: number }) {
    if (!chegouArquivo) return;
    const { pendencia, setor } = chegouArquivo;
    setChegouArquivo(null);
    mover.mutate(
      { pendencia, setor: { id: setor.id, name: setor.name }, comentario: `Arquivo novo do cliente — REV${rev.numero} registrada` },
      {
        // a mensagem da REV registrada já vem do formulário; aqui só o repasse
        onSuccess: () => toast.success(`Card da OP ${pendencia.checklist.referencia} foi para ${setor.name}`),
        onError: (e) => toast.error(`REV${rev.numero} registrada, mas o card não foi repassado: ${(e as Error).message}`),
      },
    );
  }
  const { data: settings } = useSettings();
  const horasAlerta = settings?.alertaAlteracaoHoras ?? HORAS_ALERTA_PADRAO;
  const aviso = useAvisoCliente();
  const [avisando, setAvisando] = useState<PendenciaResumo | null>(null);
  const [canal, setCanal] = useState<CanalAviso>('TELEFONE');
  const [obsAviso, setObsAviso] = useState('');
  const [aguardarArquivo, setAguardarArquivo] = useState(false);

  function abrirAviso(p: PendenciaResumo) {
    setCanal('TELEFONE');
    setObsAviso('');
    setAguardarArquivo(false);
    setAvisando(p);
  }

  function confirmarAviso() {
    if (!avisando) return;
    const p = avisando;
    setAvisando(null);
    aviso.marcar.mutate(
      { pendencia: p, canal, observacao: obsAviso.trim() || undefined, aguardarArquivo: aguardarArquivo || undefined },
      {
        onSuccess: () => toast.success(`OP ${p.checklist.referencia}: cliente avisado${aguardarArquivo ? ' — aguardando arquivo' : ''}`),
        onError: (e) => toast.error((e as Error).message),
      },
    );
  }

  function desfazerAviso(p: PendenciaResumo) {
    aviso.desfazer.mutate(p, {
      onSuccess: () => toast.success(`OP ${p.checklist.referencia}: aviso ao cliente desfeito`),
      onError: (e) => toast.error((e as Error).message),
    });
  }

  const podeArrastar = (p: PendenciaResumo) => executo.has(p.setorAtual.id) && p.status !== 'EM_REVISAO';
  const aceita = (setorId: string) => !!arrastando && arrastando.setorAtual.id !== setorId;

  const soltar = (setor: SetorRef) => {
    if (arrastando && aceita(setor.id)) {
      setComentario('');
      setAvisarNoRepasse(false);
      // esperando arquivo do cliente e soltou na pré: chegou arquivo novo → registrar a alteração
      if (arrastando.status === 'AGUARDANDO_ARQUIVO' && setor.id === arrastando.checklist.versao.modelo.setorPreenchimentoId) {
        setChegouArquivo({ pendencia: arrastando, setor });
      } else setRepasse({ pendencia: arrastando, setor });
    }
    setArrastando(null);
    setSobre(null);
  };

  const confirmar = () => {
    if (!repasse) return;
    const { pendencia, setor } = repasse;
    setRepasse(null);
    mover.mutate(
      { pendencia, setor: { id: setor.id, name: setor.name }, comentario: comentario.trim() || undefined, avisarCliente: avisarNoRepasse },
      {
        onSuccess: () => toast.success(`OP ${pendencia.checklist.referencia} repassada para ${setor.name}`),
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };

  return (
    <AppShell title="Conferência por setor">
      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
      <div className="flex gap-3 overflow-x-auto pb-2 h-full items-start">
        {setores?.map((s) => {
          const doSetor = pendencias?.filter((p) => p.setorAtual.id === s.id) ?? [];
          const alvo = aceita(s.id);
          const destacado = alvo && sobre === s.id;
          return (
            <section
              key={s.id}
              data-coluna-setor={s.name}
              onDragOver={(e) => {
                if (!alvo) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (sobre !== s.id) setSobre(s.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre((atual) => (atual === s.id ? null : atual));
              }}
              onDrop={(e) => {
                e.preventDefault();
                soltar(s);
              }}
              className="w-80 shrink-0 rounded-lg flex flex-col max-h-full transition-colors"
              style={{
                background: destacado ? 'color-mix(in srgb, var(--accent) 10%, var(--bg-1))' : 'var(--bg-1)',
                border: destacado ? '1px dashed var(--accent)' : alvo ? '1px dashed var(--border)' : '1px solid var(--border)',
              }}
            >
              <header className="flex items-center justify-between px-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }}>
                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
                  {s.name}
                </span>
                <span className="text-[11px] px-1.5 rounded-full" style={{ background: doSetor.length ? 'var(--c-warn-dim)' : 'var(--bg-2)', color: doSetor.length ? 'var(--c-warn)' : 'var(--text-3)' }}>
                  {doSetor.length}
                </span>
              </header>
              <div className="p-2 space-y-2 overflow-y-auto min-h-16">
                {doSetor.length === 0 && (
                  <p className="text-[11px] text-center py-4" style={{ color: 'var(--text-3)' }}>
                    {destacado ? 'Soltar aqui para repassar' : 'Nada pendente'}
                  </p>
                )}
                {doSetor.map((p) => {
                  const arrastavel = podeArrastar(p);
                  const estado = estadoAviso(p, agora, horasAlerta);
                  return (
                    <Link
                      key={p.id}
                      href={`/checklists/${p.checklistId}`}
                      data-pendencia={p.checklist.referencia}
                      draggable={arrastavel}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', p.id);
                        setArrastando(p);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setSobre(null);
                      }}
                      onClick={(e) => {
                        // evita abrir a OP ao soltar um arraste
                        if (arrastando) e.preventDefault();
                      }}
                      title={arrastavel ? 'Arraste para outro setor para repassar' : undefined}
                      className={`block p-2.5 rounded-md ${arrastavel ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      data-aviso={estado ?? 'nenhum'}
                      data-recado={p.recados?.length ? 'sim' : 'nao'}
                      style={{
                        background: 'var(--bg-2)',
                        // recado de outro setor esperando ciente: contorno roxo
                        boxShadow: p.recados?.length ? `0 0 0 2px ${COR_RECADO}` : undefined,
                        border: '1px solid var(--border-subtle)',
                        // barra do aviso ao cliente: verde avisado, laranja avisar, vermelho atrasado
                        borderLeft: estado ? `4px solid ${COR_AVISO[estado]}` : '1px solid var(--border-subtle)',
                        opacity: arrastando?.id === p.id ? 0.4 : 1,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium truncate flex items-center gap-1" style={{ color: 'var(--text-1)' }}>
                          {arrastavel && <i className="ri-draggable text-[13px]" style={{ color: 'var(--text-3)' }} />}
                          OP {p.checklist.referencia}
                          {PARTE[p.parte] && (
                            <span
                              className="ml-1 px-1.5 rounded text-[10px] font-medium"
                              style={{ color: PARTE[p.parte]!.cor, border: `1px solid ${PARTE[p.parte]!.cor}` }}
                              data-parte={p.parte}
                            >
                              <i className={PARTE[p.parte]!.icone} /> {PARTE[p.parte]!.rotulo}
                            </span>
                          )}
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
                      {p.recados?.map((r) => (
                        <div
                          key={r.id}
                          className="mt-1.5 px-2 py-1 rounded text-[11px]"
                          style={{ background: `color-mix(in srgb, ${COR_RECADO} 14%, transparent)`, color: 'var(--text-1)' }}
                          title={`${r.autorNome} · ${dataHora(r.criadoEm)} — abra a OP para dar ciente`}
                          data-testid="selo-recado"
                        >
                          <b style={{ color: COR_RECADO }}>
                            <i className="ri-mail-unread-line" /> Recado {r.setorDe ? `do ${r.setorDe.name}` : ''}:
                          </b>{' '}
                          <span className="line-clamp-2 inline">{r.texto}</span>
                        </div>
                      ))}
                      {(estado || podeAvisar(p.setorAtual.id)) && (
                        <LinhaAviso
                          pendencia={p}
                          estado={estado}
                          agora={agora}
                          pode={podeAvisar(p.setorAtual.id)}
                          onAvisar={() => abrirAviso(p)}
                          onDesfazer={() => desfazerAviso(p)}
                        />
                      )}
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 flex-wrap">
                          <Selo rotulo={STATUS_PENDENCIA[p.status]} pequeno />
                          <SeloAprovacao resumo={p.checklist} />
                        </span>
                        {p.podeSeparar && executo.has(p.setorAtual.id) && p.status !== 'EM_REVISAO' && (
                          <button
                            type="button"
                            onClick={semAbrir(() => setSeparando(p))}
                            className="px-2 py-0.5 rounded-md text-[11px] font-medium"
                            style={{ color: 'var(--text-2)', border: '1px solid var(--border)', background: 'transparent' }}
                            title="Separar em duas pendências: arquivo (cliente) e estrutura (PCP/Comercial)"
                          >
                            <i className="ri-git-branch-line" /> Separar
                          </button>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {repasse && (
        <Modal titulo={`Repassar OP ${repasse.pendencia.checklist.referencia}`} onClose={() => setRepasse(null)} largura="max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmar();
            }}
            className="space-y-3"
          >
            <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
              De <strong>{repasse.pendencia.setorAtual.name}</strong> para <strong>{repasse.setor.name}</strong>. A OP fica
              &quot;Aguardando decisão&quot; com {repasse.setor.name}, que recebe o aviso.
            </p>
            <label className="block">
              <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
                Comentário (opcional)
              </span>
              <textarea
                autoFocus
                rows={3}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    confirmar();
                  }
                }}
                placeholder="Ex.: conferir preço com o cliente"
                maxLength={2000}
                className={`${inputClasse} resize-y`}
                style={inputStyle}
              />
            </label>
            <label className="flex items-start gap-2 text-[12px]" style={{ color: 'var(--text-2)' }}>
              <input type="checkbox" className="mt-0.5" checked={avisarNoRepasse} onChange={(e) => setAvisarNoRepasse(e.target.checked)} />
              <span>
                <b>Precisa avisar o cliente</b> — o card fica com a barra laranja até alguém clicar em &quot;Marcar como avisado&quot;
                {repasse.pendencia.clienteAvisadoEm && ' (o aviso anterior era de outro problema)'}
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <BotaoSecundario type="button" onClick={() => setRepasse(null)}>
                Cancelar
              </BotaoSecundario>
              <BotaoPrimario type="submit">Repassar</BotaoPrimario>
            </div>
          </form>
        </Modal>
      )}

      {separando && (
        <SepararPendencia pendencia={separando} checklistId={separando.checklistId} referencia={separando.checklist.referencia} onClose={() => setSeparando(null)} />
      )}

      {chegouArquivo && (
        <Modal titulo={`Arquivo novo do cliente — OP ${chegouArquivo.pendencia.checklist.referencia}`} onClose={() => setChegouArquivo(null)} largura="max-w-2xl">
          <div className="space-y-3" data-testid="modal-chegou-arquivo">
            <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
              A OP estava <b>aguardando arquivo do cliente</b>. Registre a alteração que chegou: ela entra no quadro de alterações e o card
              vai para <b>{chegouArquivo.setor.name}</b>.
            </p>
            <RegistrarAlteracao
              op={{
                id: chegouArquivo.pendencia.checklistId,
                referencia: chegouArquivo.pendencia.checklist.referencia,
                cliente: chegouArquivo.pendencia.checklist.client.name,
                enderecoRede: chegouArquivo.pendencia.checklist.enderecoRede,
              }}
              onDone={alteracaoRegistrada}
            />
            <div className="flex justify-between items-center gap-2 text-[12px]">
              <button
                type="button"
                className="underline"
                style={{ color: 'var(--text-3)' }}
                onClick={() => {
                  // não é alteração do cliente: repasse comum
                  setRepasse(chegouArquivo);
                  setChegouArquivo(null);
                }}
              >
                Só repassar, sem registrar alteração
              </button>
              <BotaoSecundario type="button" onClick={() => setChegouArquivo(null)}>
                Cancelar
              </BotaoSecundario>
            </div>
          </div>
        </Modal>
      )}

      {avisando && (
        <Modal titulo={`Cliente avisado — OP ${avisando.checklist.referencia}`} onClose={() => setAvisando(null)} largura="max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              confirmarAviso();
            }}
            className="space-y-3"
            data-testid="modal-aviso"
          >
            <p className="text-[12px] line-clamp-4" style={{ color: 'var(--text-2)' }} title={avisando.motivo}>
              <b>{avisando.checklist.client.name}</b> — {avisando.motivo}
            </p>
            <fieldset>
              <legend className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
                Como avisou?
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CANAL_AVISO) as CanalAviso[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCanal(c)}
                    aria-pressed={canal === c}
                    className="px-2.5 py-1.5 rounded-md text-[12px] flex items-center gap-1"
                    style={
                      canal === c
                        ? { background: 'var(--accent)', color: '#00131c', border: '1px solid var(--accent)' }
                        : { background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)' }
                    }
                  >
                    <i className={CANAL_AVISO[c].icone} /> {CANAL_AVISO[c].rotulo}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
                Observação (opcional)
              </span>
              <textarea
                autoFocus
                rows={2}
                value={obsAviso}
                onChange={(e) => setObsAviso(e.target.value)}
                placeholder="Ex.: falei com o João, manda arquivo novo amanhã"
                maxLength={2000}
                className={`${inputClasse} resize-y`}
                style={inputStyle}
              />
            </label>
            {avisando.status === 'ABERTA' && (
              <label className="flex items-start gap-2 text-[12px]" style={{ color: 'var(--text-2)' }}>
                <input type="checkbox" className="mt-0.5" checked={aguardarArquivo} onChange={(e) => setAguardarArquivo(e.target.checked)} />
                <span>
                  Passar para <b>Aguardando arquivo do cliente</b>
                </span>
              </label>
            )}
            <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              Fica na linha do tempo da OP: quem avisou, quando e como.
            </p>
            <div className="flex justify-end gap-2">
              <BotaoSecundario type="button" onClick={() => setAvisando(null)}>
                Cancelar
              </BotaoSecundario>
              <BotaoPrimario type="submit">Marcar cliente avisado</BotaoPrimario>
            </div>
          </form>
        </Modal>
      )}
    </AppShell>
  );
}
