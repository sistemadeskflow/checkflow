'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { useBuscaLinhaTempo, useLinhaTempo } from '@/lib/hooks';
import { duracao, duracaoAtual, TIPO_EVENTO, type EtapaLinha, type EventoLinha, type LinhaTempoOp, type OpEncontrada } from '@/lib/linha-tempo';
import { STATUS_CHECKLIST, dataHora } from '@/lib/rotulos';
import { useAgora } from '@/lib/useAgora';

const cartao = { background: 'var(--bg-1)', border: '1px solid var(--border)' } as const;
const EXCLUIDA = { texto: 'Excluída', cor: 'var(--text-3)', icone: 'ri-delete-bin-line' };
const rotuloStatus = (s: OpEncontrada['status']) => (s === 'EXCLUIDA' ? EXCLUIDA : STATUS_CHECKLIST[s]);
const NOME_PARTE = { GERAL: null, ARQUIVO: 'Arquivo', ESTRUTURA: 'Estrutura' } as const;

/** Linha do tempo da OP: digita o nº da OP e vê tudo o que aconteceu, quem fez e quanto tempo ficou em cada etapa. */
export default function LinhaTempoPage({ searchParams }: { searchParams: Promise<{ op?: string; id?: string }> }) {
  const inicial = use(searchParams);
  const router = useRouter();
  const [busca, setBusca] = useState(inicial.op ?? '');
  const [escolhida, setEscolhida] = useState<string | null>(inicial.id ?? null);
  const { data: achadas, isFetching: buscando } = useBuscaLinhaTempo(busca);

  // um resultado só, com o nº exato: abre direto
  const exata = achadas?.length === 1 && achadas[0].referencia.toLowerCase() === busca.trim().toLowerCase() ? achadas[0].id : null;
  const id = escolhida ?? exata;

  function escolher(op: OpEncontrada) {
    setEscolhida(op.id);
    router.replace(`/linha-tempo?op=${encodeURIComponent(op.referencia)}&id=${op.id}`);
  }

  return (
    <AppShell title="Linha do tempo da OP">
      <div className="space-y-4 max-w-6xl">
        <div className="p-4 rounded-lg" style={cartao}>
          <label className="block text-[12px] mb-1.5" style={{ color: 'var(--text-2)' }}>
            Nº da OP
          </label>
          <div className="relative max-w-md">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-3)' }} />
            <input
              autoFocus
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setEscolhida(null);
              }}
              placeholder="ex.: P26767"
              className="w-full pl-9 pr-3 py-2 rounded-md text-[14px]"
              style={{ background: 'var(--bg-0)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
              data-testid="busca-op"
            />
          </div>
          {busca.trim().length >= 2 && !id && (
            <div className="mt-3 space-y-1">
              {buscando && !achadas && <p className="text-[12px]" style={{ color: 'var(--text-3)' }}>Procurando…</p>}
              {achadas?.length === 0 && <p className="text-[12px]" style={{ color: 'var(--text-3)' }}>Nenhuma OP com “{busca.trim()}”.</p>}
              {achadas?.map((op) => {
                const st = rotuloStatus(op.status);
                return (
                  <button
                    key={op.id}
                    onClick={() => escolher(op)}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-left text-[13px] hover:brightness-110"
                    style={{ background: 'var(--bg-0)', border: '1px solid var(--border)' }}
                  >
                    <span className="font-semibold" style={{ color: 'var(--text-1)' }}>
                      OP {op.referencia}
                    </span>
                    <span className="truncate flex-1" style={{ color: 'var(--text-2)' }}>
                      {op.cliente}
                    </span>
                    <span className="text-[11px]" style={{ color: st.cor }}>
                      <i className={st.icone} /> {st.texto}
                    </span>
                    {op.criadoEm && (
                      <span className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                        aberta {dataHora(op.criadoEm)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {id && <Linha id={id} />}
      </div>
    </AppShell>
  );
}

function Linha({ id }: { id: string }) {
  const { data, isLoading, error } = useLinhaTempo(id);
  const agora = useAgora(30_000);
  if (isLoading) return <p style={{ color: 'var(--text-3)' }}>Carregando…</p>;
  if (error) return <p style={{ color: 'var(--c-err)' }}>{error.message}</p>;
  if (!data) return null;
  return (
    <>
      <Cabecalho l={data} agora={agora} />
      {data.etapas.length ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="space-y-4 min-w-0">
            <PorSetor l={data} agora={agora} />
            <Etapas etapas={data.etapas} agora={agora} />
          </div>
          <Eventos eventos={data.eventos} />
        </div>
      ) : (
        <Eventos eventos={data.eventos} />
      )}
    </>
  );
}

function Cabecalho({ l, agora }: { l: LinhaTempoOp; agora: number }) {
  const st = rotuloStatus(l.op.status);
  const total = l.inicio && !l.fim ? agora - new Date(l.inicio).getTime() : l.totalMs;
  return (
    <div className="p-4 rounded-lg flex flex-wrap items-center gap-x-6 gap-y-2" style={cartao} data-testid="cabecalho-linha">
      <div>
        <div className="text-[18px] font-semibold" style={{ color: 'var(--text-1)' }}>
          OP {l.op.referencia}
          {l.op.status !== 'EXCLUIDA' && (
            <Link href={`/checklists/${l.op.id}`} className="ml-2 text-[12px] font-normal" style={{ color: 'var(--accent)' }}>
              abrir OP <i className="ri-arrow-right-up-line" />
            </Link>
          )}
        </div>
        <div className="text-[12px]" style={{ color: 'var(--text-2)' }}>
          {l.op.cliente ?? '—'}
        </div>
      </div>
      <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold" style={{ color: st.cor, border: `1px solid ${st.cor}` }}>
        <i className={st.icone} /> {st.texto}
      </span>
      <Info rotulo="Aberta" valor={l.inicio ? dataHora(l.inicio) : '—'} />
      <Info rotulo={l.op.status === 'EXCLUIDA' ? 'Excluída' : 'Encerrada'} valor={l.fim ? dataHora(l.fim) : 'em andamento'} />
      <Info rotulo={l.fim ? 'Tempo total' : 'Tempo até agora'} valor={duracao(total)} destaque />
      {l.op.status === 'EXCLUIDA' && (
        <p className="w-full text-[11px]" style={{ color: 'var(--text-3)' }}>
          <i className="ri-information-line" /> A OP foi excluída: sobrou só o que ficou na auditoria — sem as etapas e os tempos.
        </p>
      )}
    </div>
  );
}

function Info({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>
        {rotulo}
      </div>
      <div className={destaque ? 'text-[15px] font-semibold' : 'text-[13px]'} style={{ color: destaque ? 'var(--accent)' : 'var(--text-1)' }}>
        {valor}
      </div>
    </div>
  );
}

function PorSetor({ l, agora }: { l: LinhaTempoOp; agora: number }) {
  // etapas em andamento crescem com o relógio da tela
  const soma = new Map<string, number>();
  for (const e of l.etapas) {
    const setor = e.setor ?? (e.tipo === 'ALTERACAO' ? 'Revisões (arte-final)' : 'Sem setor');
    soma.set(setor, (soma.get(setor) ?? 0) + duracaoAtual(e, agora));
  }
  const linhas = [...soma.entries()].sort((a, b) => b[1] - a[1]);
  if (!linhas.length) return null;
  const maior = linhas[0][1] || 1;
  return (
    <div className="p-4 rounded-lg" style={cartao} data-testid="por-setor">
      <h3 className="text-[13px] font-semibold mb-3" style={{ color: 'var(--text-1)' }}>
        <i className="ri-time-line" /> Tempo em cada setor
      </h3>
      <div className="space-y-2">
        {linhas.map(([setor, ms]) => (
          <div key={setor} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-[12px]">
            <span className="truncate" style={{ color: 'var(--text-2)' }}>
              {setor}
            </span>
            <div className="h-2 rounded-full" style={{ background: 'var(--bg-0)' }}>
              <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (ms / maior) * 100)}%`, background: 'var(--accent)' }} />
            </div>
            <span className="tabular-nums" style={{ color: 'var(--text-1)' }}>
              {duracao(ms)}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px]" style={{ color: 'var(--text-3)' }}>
        Quando a pendência é separada, arquivo e estrutura andam ao mesmo tempo — por isso a soma dos setores pode passar do tempo total.
      </p>
    </div>
  );
}

function Etapas({ etapas, agora }: { etapas: EtapaLinha[]; agora: number }) {
  if (!etapas.length) return null;
  return (
    <div className="p-4 rounded-lg" style={cartao} data-testid="etapas">
      <h3 className="text-[13px] font-semibold mb-3" style={{ color: 'var(--text-1)' }}>
        <i className="ri-route-line" /> Etapas
      </h3>
      <div className="space-y-1.5">
        {etapas.map((e, i) => {
          const tipo = TIPO_EVENTO[e.tipo];
          const andando = e.fim === null;
          return (
            <div
              key={i}
              className="flex items-start gap-2.5 px-2.5 py-2 rounded-md text-[12px]"
              style={{ background: andando ? 'var(--accent-dim)' : 'var(--bg-0)' }}
            >
              <i className={`${tipo.icone} mt-0.5`} style={{ color: tipo.cor }} />
              <div className="flex-1 min-w-0">
                <div style={{ color: 'var(--text-1)' }}>
                  {e.titulo}
                  {e.setor && <span style={{ color: 'var(--text-2)' }}> · {e.setor}</span>}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                  {dataHora(e.inicio)} → {e.fim ? dataHora(e.fim) : 'agora'}
                  {e.quem && ` · ${e.quem}`}
                </div>
              </div>
              <span className="tabular-nums font-semibold whitespace-nowrap" style={{ color: andando ? 'var(--accent)' : 'var(--text-1)' }}>
                {duracao(duracaoAtual(e, agora))}
                {andando && <span className="block text-[10px] font-normal text-right">em andamento</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Eventos({ eventos }: { eventos: EventoLinha[] }) {
  const porDia = new Map<string, EventoLinha[]>();
  for (const e of eventos) {
    const dia = new Date(e.em).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
    porDia.set(dia, [...(porDia.get(dia) ?? []), e]);
  }
  return (
    <div className="p-4 rounded-lg min-w-0" style={cartao} data-testid="eventos">
      <h3 className="text-[13px] font-semibold mb-3" style={{ color: 'var(--text-1)' }}>
        <i className="ri-history-line" /> Tudo o que aconteceu ({eventos.length})
      </h3>
      {!eventos.length && <p className="text-[12px]" style={{ color: 'var(--text-3)' }}>Nada registrado.</p>}
      {[...porDia.entries()].map(([dia, lista]) => (
        <div key={dia} className="mb-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-3)' }}>
            {dia}
          </div>
          <ol className="relative ml-2 pl-4 space-y-2.5" style={{ borderLeft: '2px solid var(--border)' }}>
            {lista.map((e, i) => {
              const tipo = TIPO_EVENTO[e.tipo];
              const parte = e.parte ? NOME_PARTE[e.parte] : null;
              return (
                <li key={i} className="relative">
                  <span
                    className="absolute -left-[25px] top-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px]"
                    style={{ background: 'var(--bg-1)', border: `1px solid ${tipo.cor}`, color: tipo.cor }}
                  >
                    <i className={tipo.icone} />
                  </span>
                  <div className="text-[12px]" style={{ color: 'var(--text-1)' }}>
                    <span className="tabular-nums mr-1.5" style={{ color: 'var(--text-3)' }}>
                      {new Date(e.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {e.titulo}
                    {parte && (
                      <span className="ml-1.5 px-1.5 py-px rounded text-[10px] font-semibold" style={{ background: 'var(--bg-0)', color: 'var(--c-warn)' }}>
                        {parte.toUpperCase()}
                      </span>
                    )}
                  </div>
                  {(e.autor || e.setor) && (
                    <div className="text-[11px]" style={{ color: 'var(--text-2)' }}>
                      {e.autor && (
                        <>
                          <i className="ri-user-line" /> {e.autor}
                        </>
                      )}
                      {e.autor && e.setor && ' · '}
                      {e.setor}
                    </div>
                  )}
                  {e.detalhe && (
                    <div className="text-[11px] whitespace-pre-wrap" style={{ color: 'var(--text-3)' }}>
                      {e.detalhe}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
