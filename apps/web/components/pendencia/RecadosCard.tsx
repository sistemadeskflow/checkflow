'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useMeusSetores, useRecados } from '@/lib/hooks';
import { dataHora, tempoDesde } from '@/lib/rotulos';
import type { PendenciaDetalhe, Recado } from '@/lib/types';
import { inputClasse, inputStyle } from '@/components/ui/form';

/** cor dos recados (distinta do aviso ao cliente, laranja, e das ações, azul) */
export const COR_RECADO = '#8b5cf6';

const erro = (e: unknown, padrao: string) => toast.error(e instanceof ApiError ? e.message : padrao);

/**
 * Recados de outros setores para este card: quem está com ele dá "ciente" (com resposta);
 * quem age em outro setor manda recado sem tirar a pendência de ninguém.
 */
export default function RecadosCard({ pendencia, checklistId }: { pendencia: PendenciaDetalhe; checklistId: string }) {
  const { user } = useAuth();
  const { data: meusSetores } = useMeusSetores();
  const { enviar, ciente } = useRecados(pendencia.id, checklistId);
  const [escrevendo, setEscrevendo] = useState(false);
  const [texto, setTexto] = useState('');
  const ativa = !['RESOLVIDA', 'CANCELADA'].includes(pendencia.status);
  const executo = new Set(meusSetores?.filter((s) => s.nivel === 'EXECUTAR').map((s) => s.id));
  const gestao = user?.role === 'ADMIN' || user?.role === 'GESTOR';
  const comOCard = executo.has(pendencia.setorAtual.id);
  // manda quem age em outro setor (a gestão sempre)
  const podeMandar = ativa && (gestao || (executo.size > 0 && !comOCard));
  const recados = pendencia.recados ?? [];
  if (!recados.length && !podeMandar) return null;

  function mandar() {
    enviar.mutate(texto.trim(), {
      onSuccess: () => {
        toast.success(`Recado enviado para ${pendencia.setorAtual.name}`);
        setTexto('');
        setEscrevendo(false);
      },
      onError: (e) => erro(e, 'Erro ao enviar o recado'),
    });
  }

  return (
    <div className="space-y-1.5" data-testid="recados-card">
      {recados.map((r) => (
        <ItemRecado
          key={r.id}
          recado={r}
          podeCiente={!r.cienteEm && (comOCard || executo.has(r.setorPara.id))}
          enviando={ciente.isPending}
          onCiente={(resposta) =>
            ciente.mutate(
              { recadoId: r.id, resposta },
              { onSuccess: () => toast.success('Ciente registrado'), onError: (e) => erro(e, 'Erro ao registrar o ciente') },
            )
          }
        />
      ))}
      {podeMandar &&
        (escrevendo ? (
          <div className="p-2 rounded-md space-y-1.5" style={{ border: `1px solid color-mix(in srgb, ${COR_RECADO} 40%, transparent)` }}>
            <div className="text-[11px] font-semibold" style={{ color: COR_RECADO }}>
              <i className="ri-mail-send-line" /> Recado para {pendencia.setorAtual.name}
              <span className="font-normal" style={{ color: 'var(--text-3)' }}>
                {' '}
                — o card continua lá; só fica destacado até darem ciente
              </span>
            </div>
            <textarea
              autoFocus
              rows={3}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Ex.: o orçamento vai ser revisto, mas pode imprimir as provas e mandar para aprovação do cliente"
              className={inputClasse}
              style={inputStyle}
              data-testid="recado-texto"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEscrevendo(false)} className="px-2.5 py-1 rounded-md text-[12px]" style={{ color: 'var(--text-2)' }}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={texto.trim().length < 3 || enviar.isPending}
                onClick={mandar}
                className="px-2.5 py-1 rounded-md text-[12px] font-medium disabled:opacity-50"
                style={{ background: COR_RECADO, color: '#fff' }}
                data-testid="recado-enviar"
              >
                <i className="ri-send-plane-line" /> Enviar recado
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEscrevendo(true)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-md text-[12px] font-medium text-left"
            style={{ color: COR_RECADO, border: `1px dashed color-mix(in srgb, ${COR_RECADO} 50%, transparent)` }}
            title="Fala com quem está com este card sem mover a pendência"
            data-testid="recado-abrir"
          >
            <span>
              <i className="ri-mail-send-line" /> Mandar recado para {pendencia.setorAtual.name}
            </span>
            <span className="text-[11px] opacity-80">não move o card</span>
          </button>
        ))}
    </div>
  );
}

function ItemRecado({
  recado: r,
  podeCiente,
  enviando,
  onCiente,
}: {
  recado: Recado;
  podeCiente: boolean;
  enviando: boolean;
  onCiente: (resposta?: string) => void;
}) {
  const [resposta, setResposta] = useState('');
  const pendente = !r.cienteEm;
  return (
    <div
      className="p-2 rounded-md text-[12px]"
      style={{
        background: pendente ? `color-mix(in srgb, ${COR_RECADO} 12%, transparent)` : 'var(--bg-0)',
        borderLeft: `3px solid ${pendente ? COR_RECADO : 'var(--border)'}`,
      }}
      data-testid="recado"
    >
      <div className="text-[11px] font-semibold" style={{ color: pendente ? COR_RECADO : 'var(--text-3)' }}>
        <i className="ri-mail-line" /> Recado {r.setorDe ? `de ${r.setorDe.name}` : ''} · {r.autorNome} ·{' '}
        <span title={dataHora(r.criadoEm)}>{tempoDesde(r.criadoEm)}</span>
      </div>
      <p className="whitespace-pre-wrap mt-0.5" style={{ color: 'var(--text-1)' }}>
        {r.texto}
      </p>
      {r.cienteEm ? (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--c-success)' }}>
          <i className="ri-check-double-line" /> Ciente · {r.cienteNome} · {dataHora(r.cienteEm)}
          {r.resposta && <span style={{ color: 'var(--text-2)' }}> — {r.resposta}</span>}
        </p>
      ) : podeCiente ? (
        <div className="mt-1.5 flex gap-1.5">
          <input
            value={resposta}
            onChange={(e) => setResposta(e.target.value)}
            placeholder="Resposta (opcional)"
            className={`${inputClasse} !py-1 text-[12px]`}
            style={inputStyle}
            data-testid="recado-resposta"
          />
          <button
            type="button"
            disabled={enviando}
            onClick={() => onCiente(resposta.trim() || undefined)}
            className="shrink-0 px-2.5 py-1 rounded-md text-[12px] font-medium disabled:opacity-50"
            style={{ background: COR_RECADO, color: '#fff' }}
            data-testid="recado-ciente"
          >
            <i className="ri-check-line" /> Ciente
          </button>
        </div>
      ) : (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--text-3)' }}>
          Aguardando ciente de {r.setorPara.name}
        </p>
      )}
    </div>
  );
}
