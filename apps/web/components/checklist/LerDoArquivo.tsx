'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario } from '@/components/ui/form';
import { api, ApiError } from '@/lib/api';
import { useMasterData } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import {
  agruparArquivos,
  avisosDoGrupo,
  aplicarMedicao,
  quaisSoPreto,
  coresUsadas,
  ELEMENTOS_PADRAO,
  escolhaPadrao,
  FONTE,
  ROTULO_ACABAMENTO,
  SO_ACABAMENTO,
  type ArquivoMedido,
  type GrupoArquivos,
  type LeituraArquivo,
  type PendentePitStop,
} from '@/lib/arquivo-medido';
import type { FichaEdicao } from './FichaTecnicaForm';

const CMYK = ['Ciano', 'Magenta', 'Amarelo', 'Preto'];

/**
 * "Ler do arquivo": mede os arquivos do trabalho (PitStop / Preflight+ do Prinergy), mostra o
 * que achou e quem preenche escolhe para qual elemento vai cada arquivo. Aplicar só preenche o
 * formulário — tudo continua editável e nada é salvo até o "Salvar"/"Concluir" de sempre.
 */
export default function LerDoArquivo({ checklistId, value, onChange }: { checklistId: string; value: FichaEdicao; onChange: (v: FichaEdicao) => void }) {
  const queryClient = useQueryClient();
  const { data: cores = [] } = useMasterData('COR');
  const ler = useMutation({ mutationFn: () => api.get<LeituraArquivo>(`/checklists/${checklistId}/arquivo-medido`) });
  const [leitura, setLeitura] = useState<LeituraArquivo | null>(null);
  const [escolhas, setEscolhas] = useState<Record<string, string>>({});
  const [aplicado, setAplicado] = useState<{ antes: FichaEdicao; preenchidos: string[] } | null>(null);
  const [aplicando, setAplicando] = useState(false);

  const opcoes = useMemo(() => {
    const nomes = [...value.elements.map((e) => e.nome.trim()).filter(Boolean), ...ELEMENTOS_PADRAO, ...(leitura?.arquivos.map((a) => a.sugestao ?? '') ?? [])];
    return [...new Map(nomes.filter(Boolean).map((n) => [n.toLowerCase(), n])).values()];
  }, [value.elements, leitura]);

  // agrupado pela leitura (não pela escolha), para as linhas não pularem ao trocar o elemento
  const grupos = useMemo(() => agruparArquivos(leitura?.arquivos ?? []), [leitura]);
  const escolher = (arquivos: ArquivoMedido[], v: string) => setEscolhas((e) => ({ ...e, ...Object.fromEntries(arquivos.map((a) => [a.id, v])) }));

  function abrir() {
    ler.mutate(undefined, {
      onSuccess: (r) => {
        setLeitura(r);
        setEscolhas(Object.fromEntries(r.arquivos.map((a) => [a.id, escolhaPadrao(a)])));
        if (!r.arquivos.length) toast.info('Nenhuma medição do PitStop ou do Preflight+ na pasta do trabalho');
      },
      onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Erro ao ler a pasta do trabalho'),
    });
  }

  async function aplicar() {
    if (!leitura) return;
    const usados = leitura.arquivos.filter((a) => escolhas[a.id]).map((arquivo) => ({ arquivo, elemento: escolhas[arquivo.id] }));
    if (!usados.length) return toast.error('Escolha o elemento de pelo menos um arquivo');
    setAplicando(true);
    try {
      // cor especial que ainda não está no Banco Mestre é cadastrada (igual a criar no seletor)
      const porNome = new Map(cores.map((c) => [c.name.trim().toLowerCase(), c.id]));
      for (const nome of coresUsadas(usados.filter((u) => u.elemento !== SO_ACABAMENTO))) {
        if (porNome.has(nome.toLowerCase())) continue;
        const criada = await api.post<{ id: string }>('/master-data', { category: 'COR', name: nome });
        porNome.set(nome.toLowerCase(), criada.id);
      }
      if (porNome.size !== cores.length) queryClient.invalidateQueries({ queryKey: ['master-data'] });
      const r = aplicarMedicao(value, usados, (nome) => porNome.get(nome.trim().toLowerCase()));
      setAplicado({ antes: value, preenchidos: r.preenchidos });
      onChange(r.ficha);
      setLeitura(null);
      toast.success('Ficha preenchida pelo arquivo — confira e ajuste antes de salvar');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Não foi possível aplicar');
    } finally {
      setAplicando(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={abrir}
          disabled={ler.isPending}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium disabled:opacity-50"
          style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}
          data-testid="ler-do-arquivo"
        >
          <i className={ler.isPending ? 'ri-loader-4-line animate-spin' : 'ri-file-search-line'} />
          {ler.isPending ? 'Lendo a pasta do trabalho…' : 'Ler do arquivo (PitStop / Prinergy)'}
        </button>
        <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>
          formato, páginas, cores e sangria medidos no PDF — você revisa antes de salvar
        </span>
      </div>

      {aplicado && (
        <div className="mt-2 p-2.5 rounded-md text-[11px]" style={{ background: 'var(--accent-dim)', color: 'var(--text-2)' }} data-testid="preenchido-arquivo">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: 'var(--accent)' }}>
              <i className="ri-magic-line" /> Preenchido pelo arquivo — confira e edite o que precisar
            </span>
            <span className="flex gap-3 shrink-0">
              <button
                type="button"
                className="underline"
                onClick={() => {
                  onChange(aplicado.antes);
                  setAplicado(null);
                }}
              >
                Desfazer
              </button>
              <button type="button" aria-label="Fechar aviso" onClick={() => setAplicado(null)}>
                <i className="ri-close-line" />
              </button>
            </span>
          </div>
          <ul className="mt-1 list-disc pl-4">
            {aplicado.preenchidos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {leitura && (
        <Modal titulo="Ler do arquivo" onClose={() => setLeitura(null)} largura="max-w-6xl">
          <p className="text-[11px] mb-2 truncate" style={{ color: 'var(--text-3)' }} title={leitura.pasta}>
            <i className="ri-folder-line" /> {leitura.pasta}
          </p>
          {leitura.arquivos.length === 0 ? (
            <p className="text-[12px] py-6 text-center" style={{ color: 'var(--text-3)' }}>
              Nenhuma medição encontrada. O PitStop grava em UserDefinedFolders\PitStop\Sistema e o Prinergy em preflight+.
            </p>
          ) : (
            <>
              <p className="text-[11px] mb-2" style={{ color: 'var(--text-2)' }}>
                Escolha para qual elemento da ficha vai cada arquivo. Arquivos do mesmo elemento somam as páginas. &quot;Não usar&quot; deixa o arquivo de fora. Páginas soltas do mesmo elemento e formato vêm juntas numa linha — abra o grupo para mudar um arquivo só.
              </p>
              <Pendentes pendentes={leitura.pendentes ?? []} />
              <div className="overflow-auto max-h-[55vh] rounded-md" style={{ border: '1px solid var(--border)' }}>
                <table className="w-full text-[11px]">
                  <thead className="sticky top-0" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
                    <tr className="text-left">
                      <th className="p-2">Elemento</th>
                      <th className="p-2">Arquivo</th>
                      <th className="p-2 text-right">Pág.</th>
                      <th className="p-2">Formato (mm)</th>
                      <th className="p-2">Sangria</th>
                      <th className="p-2">Cores</th>
                      <th className="p-2">Avisos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupos.map((g) =>
                      g.arquivos.length === 1 ? (
                        <LinhaArquivo key={g.chave} arquivo={g.arquivos[0]} escolha={escolhas[g.arquivos[0].id] ?? ''} opcoes={opcoes} onEscolha={(v) => escolher([g.arquivos[0]], v)} />
                      ) : (
                        <LinhaGrupo key={g.chave} grupo={g} escolhas={escolhas} opcoes={opcoes} onEscolha={escolher} />
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <SomaPorElemento arquivos={leitura.arquivos} escolhas={escolhas} />
            </>
          )}
          {leitura.erros.length > 0 && (
            <details className="mt-2 text-[11px]" style={{ color: 'var(--c-warn)' }}>
              <summary>{leitura.erros.length} relatório(s) não lido(s)</summary>
              <ul className="list-disc pl-4">
                {leitura.erros.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="flex justify-end gap-2 mt-3">
            <BotaoSecundario type="button" onClick={() => setLeitura(null)}>
              Cancelar
            </BotaoSecundario>
            <BotaoPrimario type="button" onClick={aplicar} disabled={aplicando || !leitura.arquivos.length}>
              {aplicando ? 'Aplicando…' : 'Aplicar na ficha'}
            </BotaoPrimario>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Arquivos que o PitStop ainda não mediu — à vista, para não sumirem da conta sem ninguém notar. */
function Pendentes({ pendentes }: { pendentes: PendentePitStop[] }) {
  if (!pendentes.length) return null;
  const fora = pendentes.filter((p) => !p.cobertoPor);
  const cor = fora.length ? 'var(--c-err)' : 'var(--c-warn)';
  return (
    <div className="mb-2 p-2.5 rounded-md text-[11px]" style={{ background: fora.length ? 'var(--c-err-dim)' : 'var(--c-warn-dim)', color: 'var(--text-2)' }} data-testid="pendentes-pitstop">
      <div className="font-semibold" style={{ color: cor }}>
        <i className="ri-error-warning-line" /> {pendentes.length} arquivo{pendentes.length > 1 ? 's' : ''} ainda sem medição no PitStop
        {fora.length ? ` — ${fora.length} fora da soma, confira as páginas` : ' — medidos pelo Preflight+ do Prinergy'}
      </div>
      <ul className="mt-1 list-disc pl-4">
        {pendentes.map((p) => (
          <li key={`${p.produto}:${p.nome}`}>
            <b>{p.nome}</b>
            {p.componente ? ` (${p.componente})` : ''} — {p.motivo}
            {p.cobertoPor ? (
              <span style={{ color: 'var(--text-3)' }}> · usando {p.cobertoPor} do Preflight+</span>
            ) : (
              <span style={{ color: 'var(--c-err)' }}> · sem relatório do Preflight+ com as mesmas páginas: some à mão ou aguarde o PitStop e leia de novo</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Soma das páginas marcadas por elemento — para bater com o total esperado antes de aplicar. */
function SomaPorElemento({ arquivos, escolhas }: { arquivos: ArquivoMedido[]; escolhas: Record<string, string> }) {
  const soma = new Map<string, { paginas: number; arquivos: number }>();
  for (const a of arquivos) {
    const e = escolhas[a.id];
    if (!e || e === SO_ACABAMENTO) continue;
    const s = soma.get(e) ?? { paginas: 0, arquivos: 0 };
    soma.set(e, { paginas: s.paginas + a.paginas, arquivos: s.arquivos + 1 });
  }
  if (!soma.size) return null;
  return (
    <div className="mt-2 text-[11px] flex gap-3 flex-wrap" style={{ color: 'var(--text-2)' }} data-testid="soma-paginas">
      <span style={{ color: 'var(--text-3)' }}>Soma das páginas marcadas:</span>
      {[...soma].map(([e, s]) => (
        <span key={e}>
          <b style={{ color: 'var(--text-1)' }}>{e}</b> {s.paginas} pág. <span style={{ color: 'var(--text-3)' }}>({s.arquivos} arquivo{s.arquivos > 1 ? 's' : ''})</span>
        </span>
      ))}
    </div>
  );
}

const MISTO = '__misto__';

function SeletorElemento({ rotulo, valor, opcoes, acabamento, onEscolha }: { rotulo: string; valor: string; opcoes: string[]; acabamento: boolean; onEscolha: (v: string) => void }) {
  return (
    <select
      aria-label={rotulo}
      value={valor}
      onChange={(e) => onEscolha(e.target.value)}
      className="px-1.5 py-1 rounded-md text-[11px] outline-none"
      style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
    >
      {valor === MISTO && (
        <option value={MISTO} disabled>
          (vários)
        </option>
      )}
      <option value="">— não usar —</option>
      {opcoes.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      {acabamento && <option value={SO_ACABAMENTO}>só acabamento</option>}
    </select>
  );
}

/** Vários arquivos (páginas soltas) numa linha: um seletor para todos; abre para ver/mudar um a um. */
function LinhaGrupo({
  grupo: g,
  escolhas,
  opcoes,
  onEscolha,
}: {
  grupo: GrupoArquivos;
  escolhas: Record<string, string>;
  opcoes: string[];
  onEscolha: (arquivos: ArquivoMedido[], v: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const valores = new Set(g.arquivos.map((a) => escolhas[a.id] ?? ''));
  const valor = valores.size === 1 ? [...valores][0] : MISTO;
  const usados = g.arquivos.filter((a) => escolhas[a.id]);
  const paginasUsadas = usados.reduce((s, a) => s + a.paginas, 0);
  const fontes = [...new Set(g.arquivos.map((a) => FONTE[a.fonte]))].join(' + ');
  const cores = [...new Set(g.arquivos.map((a) => a.resumoCores))];
  const especiais = [...new Set(g.arquivos.flatMap((a) => [...a.coresFrente, ...a.coresVerso]))].filter((c) => !CMYK.includes(c));
  const acabamentos = [...new Set(g.arquivos.flatMap((a) => a.acabamentos))];
  const sangrias = g.arquivos.map((a) => a.sangriaMm).filter((s): s is number => s !== null);
  const avisos = avisosDoGrupo(g);
  const primeiro = g.arquivos[0].nome;
  const ultimo = g.arquivos[g.arquivos.length - 1].nome;
  return (
    <>
      <tr data-grupo={g.sugestao ?? 'nao-usar'} style={{ borderTop: '1px solid var(--border-subtle)', opacity: usados.length ? 1 : 0.55, color: 'var(--text-2)', background: 'var(--bg-1)' }}>
        <td className="p-2 align-top">
          <SeletorElemento rotulo={`Elemento dos ${g.arquivos.length} arquivos`} valor={valor} opcoes={opcoes} acabamento={acabamentos.length > 0} onEscolha={(v) => onEscolha(g.arquivos, v)} />
        </td>
        <td className="p-2 align-top max-w-[320px]">
          <button type="button" onClick={() => setAberto(!aberto)} className="text-left w-full" aria-expanded={aberto}>
            <div className="font-medium flex items-center gap-1" style={{ color: 'var(--text-1)' }}>
              <i className={aberto ? 'ri-arrow-down-s-line' : 'ri-arrow-right-s-line'} />
              {g.arquivos.length} arquivos
              {usados.length > 0 && usados.length < g.arquivos.length && (
                <span className="text-[10px] font-normal" style={{ color: 'var(--c-warn)' }}>
                  ({usados.length} em uso)
                </span>
              )}
            </div>
            <div className="text-[10px] truncate" style={{ color: 'var(--text-3)' }} title={`${primeiro} … ${ultimo}`}>
              {fontes} · {primeiro} … {ultimo}
            </div>
          </button>
        </td>
        <td className="p-2 align-top text-right tabular-nums font-semibold" style={{ color: 'var(--text-1)' }} title={usados.length < g.arquivos.length ? `${paginasUsadas} em uso` : undefined}>
          {g.paginas}
        </td>
        <td className="p-2 align-top whitespace-nowrap tabular-nums">{g.larguraMm ? `${g.larguraMm} × ${g.alturaMm}` : '—'}</td>
        <td className="p-2 align-top whitespace-nowrap">{sangrias.length ? `${Math.min(...sangrias)} mm` : '—'}</td>
        <td className="p-2 align-top">
          <div>{cores.length <= 3 ? cores.join(', ') : `${cores.length} combinações`}</div>
          <SoPreto arquivos={g.arquivos} />
          {especiais.length > 0 && <div className="text-[10px]">{especiais.join(', ')}</div>}
          {acabamentos.length > 0 && (
            <div className="text-[10px] font-semibold" style={{ color: 'var(--accent)' }}>
              {acabamentos.map((x) => ROTULO_ACABAMENTO[x]).join(', ')}
            </div>
          )}
        </td>
        <td className="p-2 align-top max-w-[280px]">
          <ListaAvisos avisos={avisos} />
        </td>
      </tr>
      {aberto &&
        g.arquivos.map((a) => (
          <LinhaArquivo key={a.id} arquivo={a} escolha={escolhas[a.id] ?? ''} opcoes={opcoes} onEscolha={(v) => onEscolha([a], v)} recuo />
        ))}
    </>
  );
}

/** "só preto: pág. 6" — de onde sai a observação aplicada na ficha. */
function SoPreto({ arquivos }: { arquivos: ArquivoMedido[] }) {
  const texto = quaisSoPreto(arquivos);
  if (!texto) return null;
  return (
    <div className="text-[10px]" style={{ color: 'var(--text-3)' }} data-testid="so-preto">
      só preto: {texto.trim().slice(1, -1)}
    </div>
  );
}

function ListaAvisos({ avisos }: { avisos: string[] }) {
  if (!avisos.length) return <span style={{ color: 'var(--text-3)' }}>—</span>;
  return (
    <details>
      <summary className="cursor-pointer" style={{ color: 'var(--c-warn)' }}>
        {avisos.length} aviso{avisos.length > 1 ? 's' : ''}
      </summary>
      <ul className="list-disc pl-4 mt-1">
        {avisos.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </details>
  );
}

function LinhaArquivo({
  arquivo: a,
  escolha,
  opcoes,
  onEscolha,
  recuo = false,
}: {
  arquivo: ArquivoMedido;
  escolha: string;
  opcoes: string[];
  onEscolha: (v: string) => void;
  recuo?: boolean;
}) {
  const especiais = [...new Set([...a.coresFrente, ...a.coresVerso])].filter((c) => !CMYK.includes(c));
  const usado = !!escolha;
  return (
    <tr data-arquivo={a.nome} style={{ borderTop: '1px solid var(--border-subtle)', opacity: usado ? 1 : 0.55, color: 'var(--text-2)' }}>
      <td className={`p-2 align-top ${recuo ? 'pl-6' : ''}`}>
        <SeletorElemento rotulo={`Elemento de ${a.nome}`} valor={escolha} opcoes={opcoes} acabamento={a.acabamentos.length > 0} onEscolha={onEscolha} />
      </td>
      <td className="p-2 align-top max-w-[320px]">
        <div className="truncate font-medium" style={{ color: 'var(--text-1)' }} title={a.nome}>
          {a.nome}
        </div>
        <div className="text-[10px]" style={{ color: 'var(--text-3)' }}>
          {FONTE[a.fonte]}
          {a.produto ? ` · produto ${a.produto}` : ''}
          {a.componente ? ` · ${a.componente}` : ''}
          {a.medidoEm ? ` · ${dataHora(a.medidoEm)}` : ''}
        </div>
      </td>
      <td className="p-2 align-top text-right tabular-nums">{a.paginas}</td>
      <td className="p-2 align-top whitespace-nowrap tabular-nums">{a.larguraMm ? `${a.larguraMm} × ${a.alturaMm}` : '—'}</td>
      <td className="p-2 align-top whitespace-nowrap">{a.sangriaMm === null ? '—' : `${a.sangriaMm} mm`}</td>
      <td className="p-2 align-top">
        <div className="whitespace-nowrap">{a.resumoCores}</div>
        {a.paginas > 1 && <SoPreto arquivos={[a]} />}
        {especiais.length > 0 && <div className="text-[10px]">{especiais.join(', ')}</div>}
        {a.acabamentos.length > 0 && (
          <div className="text-[10px] font-semibold" style={{ color: 'var(--accent)' }}>
            {a.acabamentos.map((x) => ROTULO_ACABAMENTO[x]).join(', ')}
          </div>
        )}
      </td>
      <td className="p-2 align-top max-w-[280px]">
        <ListaAvisos avisos={a.avisos} />
      </td>
    </tr>
  );
}
