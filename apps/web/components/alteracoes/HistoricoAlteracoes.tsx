'use client';

import { useState } from 'react';
import { Selo } from '@/components/ui/form';
import { CANAL_ALTERACAO, STATUS_ALTERACAO } from '@/lib/alteracoes';
import { useHistoricoAlteracoes, type FiltroHistoricoAlteracoes } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import type { Alteracao } from '@/lib/types';
import ExecutarAlteracao from './ExecutarAlteracao';

const inputStyle = { background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-1)' };
const rotuloClasse = 'block text-[10px] font-semibold uppercase mb-1';

/** Hoje − n dias em AAAA-MM-DD (data local, como o input date). */
function diasAtras(n: number) {
  const d = new Date(Date.now() - n * 86400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Histórico do quadro: alterações concluídas (e canceladas/substituídas) que já saíram do quadro.
 * Filtra por texto (OP, cliente, descrição, o que foi feito), período de recebimento e situação;
 * clicar abre a alteração completa (pedido, o que foi realizado, prints, pasta).
 */
export default function HistoricoAlteracoes() {
  const [q, setQ] = useState('');
  const [de, setDe] = useState(() => diasAtras(30));
  const [ate, setAte] = useState('');
  const [status, setStatus] = useState<FiltroHistoricoAlteracoes['status'] | ''>('');
  const [aberta, setAberta] = useState<Alteracao | null>(null);

  const filtro: FiltroHistoricoAlteracoes = { q: q.trim().length >= 2 ? q.trim() : undefined, de: de || undefined, ate: ate || undefined, status: status || undefined };
  const { data: lista = [], isFetching } = useHistoricoAlteracoes(filtro);

  return (
    <section className="rounded-lg p-3 space-y-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }} data-testid="historico-alteracoes">
      <h2 className="text-[12px] font-semibold" style={{ color: 'var(--text-1)' }}>
        <i className="ri-history-line" /> Histórico de alterações
      </h2>

      <div className="grid grid-cols-2 md:grid-cols-[1fr_150px_150px_160px] gap-2 items-end">
        <label className="col-span-2 md:col-span-1">
          <span className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            Buscar
          </span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="OP, cliente, descrição ou o que foi feito…"
            aria-label="Buscar no histórico"
            className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
        </label>
        <label>
          <span className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            Recebida de
          </span>
          <input type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} aria-label="Recebida de" className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle} />
        </label>
        <label>
          <span className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            até
          </span>
          <input type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} aria-label="Recebida até" className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle} />
        </label>
        <label>
          <span className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            Situação
          </span>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Situação" className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle}>
            <option value="">Todas encerradas</option>
            <option value="CONCLUIDA">Concluídas</option>
            <option value="CANCELADA">Canceladas</option>
            <option value="SUBSTITUIDA">Substituídas</option>
          </select>
        </label>
      </div>

      <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
        {isFetching ? 'Buscando…' : `${lista.length}${lista.length === 200 ? '+ (refine o filtro)' : ''} alteração(ões)`}
        {(q || ate || status || de !== diasAtras(30)) && (
          <button
            type="button"
            onClick={() => {
              setQ('');
              setDe(diasAtras(30));
              setAte('');
              setStatus('');
            }}
            className="ml-2"
            style={{ color: 'var(--accent)' }}
          >
            limpar filtro
          </button>
        )}
      </div>

      <div className="rounded-md overflow-hidden" style={{ border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
        {lista.length === 0 && !isFetching && (
          <p className="text-[12px] p-3 text-center" style={{ color: 'var(--text-3)' }}>
            Nada encontrado com esse filtro
          </p>
        )}
        {lista.map((a, i) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setAberta(a)}
            className="w-full text-left px-3 py-2 grid grid-cols-[110px_1fr_auto] gap-3 items-start hover:brightness-95"
            style={{ borderTop: i > 0 ? '1px solid var(--border)' : undefined }}
            data-historico-alteracao={`${a.checklist.referencia}-REV${a.numero}`}
          >
            <span className="text-[12px]" style={{ color: 'var(--text-1)' }}>
              <b>OP {a.checklist.referencia}</b>
              <span className="ml-1 text-[11px] font-bold" style={{ color: 'var(--c-warn)' }}>
                REV{a.numero}
              </span>
            </span>
            <span className="text-[12px] min-w-0" style={{ color: 'var(--text-2)' }}>
              <span className="block truncate">
                {a.checklist.client.name} · recebida {dataHora(a.recebidaEm)} <i className={CANAL_ALTERACAO[a.canal].icone} />
                {a.concluidaEm && ` · concluída ${dataHora(a.concluidaEm)}${a.concluidaPor ? ` por ${a.concluidaPor.name}` : ''}`}
              </span>
              {(a.resultado || a.observacao || a.motivoEncerramento) && (
                <span className="block truncate" style={{ color: 'var(--text-3)' }}>
                  {a.resultado ?? a.motivoEncerramento ?? a.observacao}
                </span>
              )}
            </span>
            <Selo rotulo={STATUS_ALTERACAO[a.status]} pequeno />
          </button>
        ))}
      </div>

      {aberta && <ExecutarAlteracao key={aberta.id} alteracao={aberta} onClose={() => setAberta(null)} />}
    </section>
  );
}
