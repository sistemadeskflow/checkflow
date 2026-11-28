'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { agoraLocal, CANAL_ALTERACAO, STATUS_ALTERACAO } from '@/lib/alteracoes';
import { useAlteracoesDaOp, useChecklists, useRegistrarAlteracao } from '@/lib/hooks';
import { STATUS_CHECKLIST } from '@/lib/rotulos';
import type { CanalAlteracao } from '@/lib/types';
import { Selo } from '@/components/ui/form';

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };
const rotuloClasse = 'block text-[11px] font-semibold uppercase mb-1';
const TAMANHO_MAXIMO = 8 * 1024 * 1024;

type OpEscolhida = { id: string; referencia: string; cliente: string; enderecoRede: string };
type Linha = { paginas: string; descricao: string };
const linhaVazia = (): Linha => ({ paginas: '', descricao: '' });

function lerComoDataUrl(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result as string);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Registrar o recebimento de uma alteração do cliente: vira a próxima REV da OP e entra no
 * quadro de alterações para a pré-impressão executar. Recepção e pré-impressão registram.
 * `op` fixa a OP (tela da OP); sem ela, busca pelo nº.
 */
export default function RegistrarAlteracao({ op: opFixa, onDone }: { op?: OpEscolhida; onDone?: () => void }) {
  const [busca, setBusca] = useState('');
  const [escolhida, setEscolhida] = useState<OpEscolhida | null>(opFixa ?? null);
  const op = opFixa ?? escolhida;
  const { data: resultados } = useChecklists({ q: busca.trim().length >= 2 && !op ? busca : '' });
  const { data: revs = [] } = useAlteracoesDaOp(op?.id);
  const registrar = useRegistrarAlteracao();

  const [recebidaEm, setRecebidaEm] = useState(agoraLocal);
  const [canal, setCanal] = useState<CanalAlteracao>('EMAIL');
  const [pasta, setPasta] = useState<string | null>(null);
  const [observacao, setObservacao] = useState('');
  const [itens, setItens] = useState<Linha[]>([linhaVazia()]);
  const [substitui, setSubstitui] = useState(false);
  const [prints, setPrints] = useState<string[]>([]);

  const proxima = (revs.at(-1)?.numero ?? 0) + 1;
  const naoAssumidas = revs.filter((r) => r.status === 'RECEBIDA');
  const abertas = revs.filter((r) => r.status === 'RECEBIDA' || r.status === 'EM_EXECUCAO');
  const pastaSugerida = op?.enderecoRede ? `${op.enderecoRede.replace(/[\\/]+$/, '')}\\REV${proxima}` : '';
  const pastaFinal = pasta ?? pastaSugerida;

  function limpar() {
    setRecebidaEm(agoraLocal());
    setCanal('EMAIL');
    setPasta(null);
    setObservacao('');
    setItens([linhaVazia()]);
    setSubstitui(false);
    setPrints([]);
    if (!opFixa) {
      setEscolhida(null);
      setBusca('');
    }
  }

  async function colar(e: React.ClipboardEvent) {
    const arquivos = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (!arquivos.length) return;
    e.preventDefault();
    for (const a of arquivos) {
      if (a.size > TAMANHO_MAXIMO) {
        toast.error('Imagem passa de 8 MB');
        continue;
      }
      const url = await lerComoDataUrl(a);
      setPrints((p) => [...p, url]);
    }
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!op) {
      toast.error('Escolha a OP');
      return;
    }
    const preenchidos = itens.filter((i) => i.descricao.trim());
    if (!preenchidos.length) {
      toast.error('Descreva pelo menos um item da alteração');
      return;
    }
    registrar.mutate(
      {
        checklistId: op.id,
        recebidaEm: new Date(recebidaEm).toISOString(),
        canal,
        enderecoRede: pastaFinal,
        observacao: observacao.trim() || undefined,
        substituiAnteriores: substitui || undefined,
        itens: preenchidos.map((i) => ({ paginas: i.paginas.trim() || undefined, descricao: i.descricao.trim() })),
      },
      {
        onSuccess: async (criada) => {
          // prints colados vão junto, ligados a esta REV
          for (const base64 of prints) {
            await api.post(`/checklists/${op.id}/imagens`, { base64, alteracaoId: criada.id, legenda: `REV${criada.numero}` }).catch(() => toast.error('Um print não foi anexado'));
          }
          toast.success(`OP ${op.referencia}: REV${criada.numero} registrada — está no quadro de alterações`);
          limpar();
          onDone?.();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao registrar alteração'),
      },
    );
  }

  const mudarItem = (i: number, campo: keyof Linha, valor: string) => setItens((l) => l.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));

  return (
    <form onSubmit={enviar} className="rounded-lg p-5 space-y-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }} data-testid="registrar-alteracao">
      <div>
        <h2 className="text-[15px] font-semibold flex items-center gap-2" style={{ color: 'var(--text-1)' }}>
          Registrar alteração do cliente
          {op && (
            <span className="text-[11px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'var(--c-warn-dim)', color: 'var(--c-warn)' }} data-testid="proxima-rev">
              será a REV{proxima}
            </span>
          )}
        </h2>
        <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-3)' }}>
          Cada envio do cliente vira uma revisão (REV1, REV2…) e entra no quadro de alterações para a pré-impressão executar.
        </p>
      </div>

      {!opFixa && (
        <div>
          <label htmlFor="alt-op" className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            OP *
          </label>
          {op ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md" style={inputStyle}>
              <span className="text-[13px]">
                <b>OP {op.referencia}</b> · {op.cliente}
              </span>
              <button type="button" onClick={() => setEscolhida(null)} className="text-[11px]" style={{ color: 'var(--accent)' }}>
                trocar
              </button>
            </div>
          ) : (
            <>
              <input
                id="alt-op"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Digite o nº da OP ou o cliente…"
                autoComplete="off"
                className="w-full px-3 py-2 rounded-md text-[13px] outline-none"
                style={inputStyle}
              />
              {busca.trim().length >= 2 && (
                <div className="mt-1 rounded-md overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                  {(resultados ?? []).slice(0, 6).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setEscolhida({ id: r.id, referencia: r.referencia, cliente: r.client.name, enderecoRede: r.enderecoRede })}
                      className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[12px] text-left"
                      style={{ background: 'var(--bg-2)', color: 'var(--text-1)', borderBottom: '1px solid var(--border)' }}
                    >
                      <span>
                        <b>OP {r.referencia}</b> · {r.client.name}
                      </span>
                      <Selo rotulo={STATUS_CHECKLIST[r.status]} pequeno />
                    </button>
                  ))}
                  {resultados?.length === 0 && (
                    <p className="px-3 py-2 text-[12px]" style={{ color: 'var(--text-3)' }}>
                      Nenhuma OP encontrada
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {op && revs.length > 0 && (
        <div className="text-[11px] flex flex-wrap gap-1.5 items-center" style={{ color: 'var(--text-3)' }}>
          Revisões desta OP:
          {revs.map((r) => (
            <span key={r.id} className="inline-flex items-center gap-1">
              <b style={{ color: 'var(--text-2)' }}>REV{r.numero}</b> <Selo rotulo={STATUS_ALTERACAO[r.status]} pequeno />
            </span>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="alt-recebida" className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            Recebida em *
          </label>
          <input id="alt-recebida" type="datetime-local" required value={recebidaEm} max={agoraLocal()} onChange={(e) => setRecebidaEm(e.target.value)} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle} />
        </div>
        <div>
          <label htmlFor="alt-canal" className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
            Canal
          </label>
          <select id="alt-canal" value={canal} onChange={(e) => setCanal(e.target.value as CanalAlteracao)} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle}>
            {Object.entries(CANAL_ALTERACAO).map(([v, c]) => (
              <option key={v} value={v}>
                {c.texto}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="alt-pasta" className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
          Pasta dos arquivos da revisão
        </label>
        <input
          id="alt-pasta"
          value={pastaFinal}
          onChange={(e) => setPasta(e.target.value)}
          placeholder="\\servidor\trabalhos\OP\REV1"
          className="w-full px-3 py-2 rounded-md text-[13px] outline-none font-mono"
          style={inputStyle}
        />
      </div>

      <div>
        <span className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
          O que o cliente pediu *
        </span>
        <div className="space-y-1.5">
          {itens.map((item, i) => (
            <div key={i} className="flex gap-1.5" data-item-alteracao={i}>
              <input
                aria-label={`Páginas do item ${i + 1}`}
                value={item.paginas}
                onChange={(e) => mudarItem(i, 'paginas', e.target.value)}
                placeholder="Pág. (5, 12-14, capa)"
                className="w-36 px-2 py-1.5 rounded-md text-[12px] outline-none"
                style={inputStyle}
              />
              <input
                aria-label={`Descrição do item ${i + 1}`}
                value={item.descricao}
                onChange={(e) => mudarItem(i, 'descricao', e.target.value)}
                onKeyDown={(e) => {
                  // Enter na última linha abre outra (não envia o formulário)
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (i === itens.length - 1 && item.descricao.trim()) setItens((l) => [...l, linhaVazia()]);
                }}
                placeholder="Ex.: trocar a foto do topo"
                className="flex-1 px-2 py-1.5 rounded-md text-[12px] outline-none"
                style={inputStyle}
              />
              <button
                type="button"
                aria-label={`Remover item ${i + 1}`}
                onClick={() => setItens((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [linhaVazia()]))}
                className="px-2 rounded-md"
                style={{ color: 'var(--c-err)' }}
              >
                <i className="ri-delete-bin-line" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setItens((l) => [...l, linhaVazia()])} className="mt-1.5 text-[12px]" style={{ color: 'var(--accent)' }}>
          + item
        </button>
      </div>

      <div>
        <label htmlFor="alt-obs" className={rotuloClasse} style={{ color: 'var(--text-3)' }}>
          Observações
        </label>
        <textarea
          id="alt-obs"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          onPaste={colar}
          rows={2}
          maxLength={2000}
          placeholder="Ex.: cliente pediu urgência; arquivo veio em PDF fechado… (cole aqui o print do e-mail com Ctrl+V)"
          className="w-full px-3 py-2 rounded-md text-[13px] outline-none resize-none"
          style={inputStyle}
        />
        {prints.length > 0 && (
          <div className="flex gap-1.5 flex-wrap mt-1.5">
            {prints.map((p, i) => (
              <div key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- prévia local antes de enviar */}
                <img src={p} alt={`Print ${i + 1}`} className="h-16 rounded" style={{ border: '1px solid var(--border)', background: '#fff' }} />
                <button
                  type="button"
                  aria-label={`Remover print ${i + 1}`}
                  onClick={() => setPrints((l) => l.filter((_, j) => j !== i))}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full text-[10px] flex items-center justify-center"
                  style={{ background: 'var(--c-err)', color: '#fff' }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {naoAssumidas.length > 0 && (
        <label className="flex items-start gap-2 text-[12px]" style={{ color: 'var(--text-2)' }}>
          <input type="checkbox" checked={substitui} onChange={(e) => setSubstitui(e.target.checked)} className="mt-0.5" />
          <span>
            O cliente reenviou tudo — substituir {naoAssumidas.map((r) => `REV${r.numero}`).join(', ')} (ainda não assumida{naoAssumidas.length > 1 ? 's' : ''})
          </span>
        </label>
      )}
      {abertas.length > 0 && !substitui && (
        <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
          <i className="ri-information-line" /> {abertas.length} revisão(ões) desta OP ainda em aberto — a REV{proxima} será executada depois delas.
        </p>
      )}

      <div className="flex justify-end">
        <button type="submit" disabled={registrar.isPending} className="px-5 py-2 rounded-md text-[13px] font-semibold disabled:opacity-50" style={{ background: 'var(--c-warn)', color: '#1a1200' }}>
          <i className="ri-file-edit-line" /> Registrar alteração
        </button>
      </div>
    </form>
  );
}
