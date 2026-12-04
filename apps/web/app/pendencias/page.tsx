'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, Selo, inputClasse, inputStyle } from '@/components/ui/form';
import { useMeusSetores, useMoverPendencia, usePendencias, useSectors } from '@/lib/hooks';
import { useAgora } from '@/lib/useAgora';
import { STATUS_PENDENCIA, tempoDesde } from '@/lib/rotulos';
import type { PendenciaResumo, SetorRef } from '@/lib/types';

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
  const [arrastando, setArrastando] = useState<PendenciaResumo | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [repasse, setRepasse] = useState<{ pendencia: PendenciaResumo; setor: SetorRef } | null>(null);
  const [comentario, setComentario] = useState('');

  const podeArrastar = (p: PendenciaResumo) => executo.has(p.setorAtual.id) && p.status !== 'EM_REVISAO';
  const aceita = (setorId: string) => !!arrastando && arrastando.setorAtual.id !== setorId;

  const soltar = (setor: SetorRef) => {
    if (arrastando && aceita(setor.id)) {
      setComentario('');
      setRepasse({ pendencia: arrastando, setor });
    }
    setArrastando(null);
    setSobre(null);
  };

  const confirmar = () => {
    if (!repasse) return;
    const { pendencia, setor } = repasse;
    setRepasse(null);
    mover.mutate(
      { pendencia, setor: { id: setor.id, name: setor.name }, comentario: comentario.trim() || undefined },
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
                      style={{
                        background: 'var(--bg-2)',
                        border: '1px solid var(--border-subtle)',
                        opacity: arrastando?.id === p.id ? 0.4 : 1,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium truncate flex items-center gap-1" style={{ color: 'var(--text-1)' }}>
                          {arrastavel && <i className="ri-draggable text-[13px]" style={{ color: 'var(--text-3)' }} />}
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
            <div className="flex justify-end gap-2">
              <BotaoSecundario type="button" onClick={() => setRepasse(null)}>
                Cancelar
              </BotaoSecundario>
              <BotaoPrimario type="submit">Repassar</BotaoPrimario>
            </div>
          </form>
        </Modal>
      )}
    </AppShell>
  );
}
