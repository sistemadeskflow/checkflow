'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, Campo, Selo, cartaoStyle, inputClasse, inputPequeno, inputStyle } from '@/components/ui/form';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAcoesFluxo, useRemoverAcao, useSalvarAcao, useSectors } from '@/lib/hooks';
import { COR_ACAO, EFEITO, STATUS_PENDENCIA } from '@/lib/rotulos';
import type { AcaoFluxo, CampoAcao, CorAcao, EfeitoAcao, StatusPendencia } from '@/lib/types';

const STATUS_ORIGEM: StatusPendencia[] = ['ABERTA', 'AGUARDANDO_ARQUIVO', 'EM_REVISAO'];

/** Ações que cada setor pode tomar numa pendência — o fluxo entre setores é este cadastro. */
export default function FluxoPage() {
  const { user } = useAuth();
  const podeEditar = user?.role === 'ADMIN';
  const { data: setores } = useSectors();
  const { data: acoes, isLoading } = useAcoesFluxo();
  const remover = useRemoverAcao();
  const [editando, setEditando] = useState<AcaoFluxo | 'nova' | null>(null);

  return (
    <AppShell
      title="Fluxo entre setores"
      acoes={
        podeEditar && (
          <button onClick={() => setEditando('nova')} className="flex items-center gap-1.5 h-8 px-3 rounded-md text-[12px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
            <i className="ri-add-line" /> Nova ação
          </button>
        )
      }
    >
      <p className="text-[12px] mb-4 max-w-3xl" style={{ color: 'var(--text-3)' }}>
        Quando um checklist fecha com problema, a pendência vai para o setor definido no modelo. Em cada setor, aparecem as ações
        cadastradas aqui para a situação da pendência; cada ação encaminha para outro setor e/ou executa um efeito (reabrir o
        checklist, aguardar arquivo, alterar orçamento, resolver…). {!podeEditar && 'Só o administrador altera o fluxo.'}
      </p>
      {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        {setores?.map((s) => {
          const doSetor = acoes?.filter((a) => a.setorOrigemId === s.id) ?? [];
          return (
            <section key={s.id} className="rounded-lg" style={cartaoStyle} data-fluxo-setor={s.name}>
              <header className="px-3 py-2.5 text-[13px] font-semibold flex items-center gap-2" style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <i className="ri-building-2-line" style={{ color: 'var(--accent)' }} /> {s.name}
                <span className="text-[11px] font-normal" style={{ color: 'var(--text-3)' }}>
                  {doSetor.length} ações
                </span>
              </header>
              <div className="p-2 space-y-2">
                {doSetor.length === 0 && (
                  <p className="text-[11px] text-center py-3" style={{ color: 'var(--text-3)' }}>
                    Sem ações — pendência parada aqui não terá saída
                  </p>
                )}
                {doSetor.map((a) => (
                  <div key={a.id} className="p-2.5 rounded-md" style={{ background: 'var(--bg-2)', opacity: a.ativo ? 1 : 0.5, borderLeft: `3px solid ${COR_ACAO[a.cor ?? 'accent']}` }}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-medium" style={{ color: 'var(--text-1)' }}>
                        {a.nome}
                      </span>
                      {podeEditar && (
                        <span className="flex shrink-0">
                          <button title="Editar" onClick={() => setEditando(a)} className="w-6 h-6 rounded" style={{ color: 'var(--text-3)' }}>
                            <i className="ri-edit-line" />
                          </button>
                          <button
                            title="Excluir"
                            onClick={() => {
                              if (!confirm(`Excluir a ação "${a.nome}"? O histórico das pendências é mantido.`)) return;
                              remover.mutate(a.id, {
                                onSuccess: () => toast.success('Ação excluída'),
                                onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao excluir'),
                              });
                            }}
                            className="w-6 h-6 rounded"
                            style={{ color: 'var(--c-err)' }}
                          >
                            <i className="ri-delete-bin-line" />
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {a.statusOrigem.map((st) => (
                        <Selo key={st} rotulo={STATUS_PENDENCIA[st]} pequeno />
                      ))}
                      <i className="ri-arrow-right-line text-[11px]" style={{ color: 'var(--text-3)' }} />
                      <span className="text-[11px]" style={{ color: 'var(--text-2)' }}>
                        {EFEITO[a.efeito].texto}
                        {a.setorDestino && (
                          <>
                            {' → '}
                            <b>{a.setorDestino.name}</b>
                          </>
                        )}
                      </span>
                    </div>
                    {(a.exigeComentario || a.campos.length > 0) && (
                      <div className="text-[10px] mt-1" style={{ color: 'var(--text-3)' }}>
                        {[a.exigeComentario && 'comentário obrigatório', ...a.campos.map((c) => c.rotulo)].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {editando && <EditorAcao acao={editando === 'nova' ? undefined : editando} onClose={() => setEditando(null)} />}
    </AppShell>
  );
}

function EditorAcao({ acao, onClose }: { acao?: AcaoFluxo; onClose: () => void }) {
  const { data: setores } = useSectors();
  const salvar = useSalvarAcao();
  const [f, setF] = useState({
    nome: acao?.nome ?? '',
    setorOrigemId: acao?.setorOrigemId ?? '',
    statusOrigem: acao?.statusOrigem ?? (['ABERTA'] as StatusPendencia[]),
    efeito: acao?.efeito ?? ('ENCAMINHAR' as EfeitoAcao),
    setorDestinoId: acao?.setorDestinoId ?? '',
    exigeComentario: acao?.exigeComentario ?? false,
    cor: (acao?.cor ?? 'accent') as CorAcao,
    ordem: acao?.ordem ?? 0,
    ativo: acao?.ativo ?? true,
  });
  const [campos, setCampos] = useState<CampoAcao[]>(acao?.campos ?? []);
  const efeito = EFEITO[f.efeito];

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (f.statusOrigem.length === 0) {
      toast.error('Marque em qual situação da pendência a ação aparece');
      return;
    }
    salvar.mutate(
      { id: acao?.id, ...f, setorDestinoId: efeito.precisaDestino ? f.setorDestinoId : null, campos },
      {
        onSuccess: () => {
          toast.success('Ação salva');
          onClose();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar ação'),
      },
    );
  }

  const opcoesSetor = setores?.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ));

  return (
    <Modal titulo={acao ? 'Editar ação' : 'Nova ação'} onClose={onClose} largura="max-w-lg">
      <form onSubmit={enviar} className="space-y-3">
        <Campo rotulo="Nome (texto do botão)">
          <input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} className={inputClasse} style={inputStyle} placeholder="Ex.: Encaminhar ao Comercial" />
        </Campo>
        <div className="grid grid-cols-2 gap-2">
          <Campo rotulo="Aparece para o setor">
            <select required value={f.setorOrigemId} onChange={(e) => setF({ ...f, setorOrigemId: e.target.value })} className={inputClasse} style={inputStyle}>
              <option value="">Selecione…</option>
              {opcoesSetor}
            </select>
          </Campo>
          <Campo rotulo="Efeito" dica={efeito.descricao}>
            <select value={f.efeito} onChange={(e) => setF({ ...f, efeito: e.target.value as EfeitoAcao })} className={inputClasse} style={inputStyle}>
              {(Object.keys(EFEITO) as EfeitoAcao[]).map((ef) => (
                <option key={ef} value={ef}>
                  {EFEITO[ef].texto}
                </option>
              ))}
            </select>
          </Campo>
        </div>
        <div>
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Quando a pendência está
          </span>
          <div className="flex gap-3 flex-wrap">
            {STATUS_ORIGEM.map((st) => (
              <label key={st} className="flex items-center gap-1 text-[12px]" style={{ color: 'var(--text-2)' }}>
                <input
                  type="checkbox"
                  checked={f.statusOrigem.includes(st)}
                  onChange={(e) => setF({ ...f, statusOrigem: e.target.checked ? [...f.statusOrigem, st] : f.statusOrigem.filter((x) => x !== st) })}
                />
                {STATUS_PENDENCIA[st].texto}
              </label>
            ))}
          </div>
        </div>
        {efeito.precisaDestino && (
          <Campo rotulo="Setor de destino">
            <select required value={f.setorDestinoId} onChange={(e) => setF({ ...f, setorDestinoId: e.target.value })} className={inputClasse} style={inputStyle}>
              <option value="">Selecione…</option>
              {opcoesSetor}
            </select>
          </Campo>
        )}
        <div className="grid grid-cols-3 gap-2 items-end">
          <Campo rotulo="Cor do botão">
            <select value={f.cor} onChange={(e) => setF({ ...f, cor: e.target.value as CorAcao })} className={inputClasse} style={inputStyle}>
              <option value="accent">Azul</option>
              <option value="warn">Laranja</option>
              <option value="err">Vermelho</option>
              <option value="neutral">Neutro</option>
            </select>
          </Campo>
          <Campo rotulo="Ordem">
            <input type="number" value={f.ordem} onChange={(e) => setF({ ...f, ordem: Number(e.target.value) })} className={inputClasse} style={inputStyle} />
          </Campo>
          <div className="space-y-1 pb-1">
            <label className="flex items-center gap-1 text-[12px]" style={{ color: 'var(--text-2)' }}>
              <input type="checkbox" checked={f.exigeComentario} onChange={(e) => setF({ ...f, exigeComentario: e.target.checked })} /> Exige comentário
            </label>
            <label className="flex items-center gap-1 text-[12px]" style={{ color: 'var(--text-2)' }}>
              <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativa
            </label>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[12px]" style={{ color: 'var(--text-2)' }}>
              Campos pedidos ao executar
            </span>
            <button
              type="button"
              onClick={() => setCampos([...campos, { chave: '', rotulo: '', tipo: 'texto', obrigatorio: true }])}
              className="text-[11px]"
              style={{ color: 'var(--accent)' }}
            >
              <i className="ri-add-line" /> campo
            </button>
          </div>
          {f.efeito === 'ALTERAR_ORCAMENTO' && (
            <p className="text-[10px] mb-1" style={{ color: 'var(--text-3)' }}>
              Use as chaves <b>orcamentoNumero</b> e <b>orcamentoValor</b> para atualizar o orçamento do checklist.
            </p>
          )}
          {f.efeito === 'REABRIR_CHECKLIST' && (
            <p className="text-[10px] mb-1" style={{ color: 'var(--text-3)' }}>
              A chave <b>arquivo</b> aparece no motivo da nova rodada.
            </p>
          )}
          <div className="space-y-1.5">
            {campos.map((c, i) => {
              const mudar = (p: Partial<CampoAcao>) => setCampos(campos.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <div key={i} className="flex gap-1.5 items-center">
                  <input required value={c.chave} onChange={(e) => mudar({ chave: e.target.value })} placeholder="chave" pattern="[a-zA-Z][a-zA-Z0-9_]*" className={`${inputPequeno} w-32`} style={inputStyle} />
                  <input required value={c.rotulo} onChange={(e) => mudar({ rotulo: e.target.value })} placeholder="Rótulo" className={`${inputPequeno} flex-1`} style={inputStyle} />
                  <select value={c.tipo} onChange={(e) => mudar({ tipo: e.target.value as CampoAcao['tipo'], opcoes: e.target.value === 'selecao' ? (c.opcoes ?? []) : undefined })} className={inputPequeno} style={inputStyle}>
                    <option value="texto">texto</option>
                    <option value="numero">número</option>
                    <option value="selecao">lista de opções</option>
                  </select>
                  {c.tipo === 'selecao' && (
                    <input
                      required
                      value={(c.opcoes ?? []).join(', ')}
                      onChange={(e) => mudar({ opcoes: e.target.value.split(',').map((o) => o.trimStart()) })}
                      onBlur={(e) => mudar({ opcoes: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) })}
                      placeholder="Opções separadas por vírgula"
                      className={`${inputPequeno} flex-1`}
                      style={inputStyle}
                    />
                  )}
                  <label className="text-[11px] flex items-center gap-0.5" style={{ color: 'var(--text-2)' }}>
                    <input type="checkbox" checked={c.obrigatorio} onChange={(e) => mudar({ obrigatorio: e.target.checked })} /> obrig.
                  </label>
                  <button type="button" onClick={() => setCampos(campos.filter((_, j) => j !== i))} style={{ color: 'var(--c-err)' }} aria-label="Remover campo">
                    <i className="ri-close-line" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <BotaoSecundario type="button" onClick={onClose} className="flex-1">
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={salvar.isPending} className="flex-1">
            Salvar
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}
