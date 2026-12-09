'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import { useModelos, useRemoverModelo, useSalvarModelo, useSectors } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { Modelo, TipoItem } from '@/lib/types';

interface DraftItem {
  label: string;
  type: TipoItem;
  section: string;
}

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };

const paraEnvio = (items: DraftItem[]) =>
  items
    .filter((i) => i.label.trim())
    .map((i, index) => ({ rotulo: i.label, ordem: index + 1, tipo: i.type, secao: i.section || undefined }));

/** Editor da lista de itens (nome + tipo + seção) — o mesmo do Deskflow. */
function ChecklistItemsEditor({ items, setItems }: { items: DraftItem[]; setItems: (items: DraftItem[]) => void }) {
  const mudar = (index: number, parcial: Partial<DraftItem>) => {
    const next = [...items];
    next[index] = { ...next[index], ...parcial };
    setItems(next);
  };
  return (
    <div>
      <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
        Itens de conferência (opcional)
      </label>
      <p className="text-[10px] mb-1.5" style={{ color: 'var(--text-3)' }}>
        A ficha técnica (dados técnicos, elementos Capa/Miolo…, acabamentos) sempre faz parte do checklist. Aqui você acrescenta itens extras
        para conferir. Todo checklist concluído vai para o setor de conferência abaixo.
      </p>
      {items.map((item, index) => (
        <div key={index} className="flex gap-1 mb-1">
          <input
            value={item.label}
            onChange={(e) => mudar(index, { label: e.target.value })}
            placeholder={`Item ${index + 1}`}
            className="flex-1 px-2 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
          {item.type === 'STATUS' && (
            <input
              value={item.section}
              onChange={(e) => mudar(index, { section: e.target.value })}
              placeholder="Seção"
              className="w-24 px-2 py-1.5 rounded-md text-[11px] outline-none"
              style={inputStyle}
            />
          )}
          <select value={item.type} onChange={(e) => mudar(index, { type: e.target.value as TipoItem })} className="px-1 py-1.5 rounded-md text-[11px] outline-none" style={inputStyle}>
            <option value="BOOLEAN">Sim/Não</option>
            <option value="TEXT">Texto</option>
            <option value="STATUS">OK/Problema/N-A</option>
          </select>
          <button type="button" onClick={() => setItems(items.filter((_, i) => i !== index))} className="px-1.5 rounded-md" style={{ color: 'var(--c-err)' }} title="Remover item">
            <i className="ri-close-line" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setItems([...items, { label: '', type: 'BOOLEAN', section: '' }])} className="text-[12px] mt-1" style={{ color: 'var(--accent)' }}>
        + adicionar item
      </button>
    </div>
  );
}

type Setores = { preenche: string; pendencia: string; arquivo: string; estrutura: string };

function SetoresSelect({
  preenche,
  pendencia,
  arquivo,
  estrutura,
  onChange,
}: Setores & {
  onChange: (v: Partial<Setores>) => void;
}) {
  const { data: sectors } = useSectors();
  const opcoes = sectors?.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ));
  return (
    <>
      <div>
        <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
          Setor que preenche (fila)
        </label>
        <select required value={preenche} onChange={(e) => onChange({ preenche: e.target.value })} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle}>
          <option value="">Selecione...</option>
          {opcoes}
        </select>
      </div>
      <div>
        <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
          Setor que confere o checklist concluído (ex.: PCP)
        </label>
        <select required value={pendencia} onChange={(e) => onChange({ pendencia: e.target.value })} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle}>
          <option value="">Selecione...</option>
          {opcoes}
        </select>
      </div>
      <div className="rounded-md p-2 space-y-2" style={{ border: '1px dashed var(--border)' }}>
        <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
          <i className="ri-git-branch-line" /> Problema de <b>arquivo</b> e de <b>estrutura</b> juntos viram duas pendências. Para onde cada uma vai
          (vazio = quem conclui escolhe):
        </p>
        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Arquivo (fala com o cliente — ex.: Recepção)
          </span>
          <select aria-label="Setor da pendência de arquivo" value={arquivo} onChange={(e) => onChange({ arquivo: e.target.value })} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle}>
            <option value="">Quem conclui escolhe</option>
            {opcoes}
          </select>
        </label>
        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Estrutura (páginas, formato… × orçado — ex.: Comercial ou PCP)
          </span>
          <select aria-label="Setor da pendência de estrutura" value={estrutura} onChange={(e) => onChange({ estrutura: e.target.value })} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle}>
            <option value="">Quem conclui escolhe</option>
            {opcoes}
          </select>
        </label>
      </div>
    </>
  );
}

/** Setores do formulário → campos do modelo. */
const setoresParaEnvio = (s: Setores) => ({
  setorPreenchimentoId: s.preenche,
  setorPendenciaId: s.pendencia,
  setorArquivoId: s.arquivo || null,
  setorEstruturaId: s.estrutura || null,
});

function EditChecklistForm({ template, onDone, onCancel }: { template: Modelo; onDone: () => void; onCancel: () => void }) {
  const salvar = useSalvarModelo();
  const [name, setName] = useState(template.nome);
  const [setores, setSetores] = useState<Setores>({
    preenche: template.setorPreenchimentoId,
    pendencia: template.setorPendenciaId,
    arquivo: template.setorArquivoId ?? '',
    estrutura: template.setorEstruturaId ?? '',
  });
  const [items, setItems] = useState<DraftItem[]>(template.versaoAtual.itens.map((i) => ({ label: i.rotulo, type: i.tipo, section: i.secao ?? '' })));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate(
          { id: template.id, nome: name, ...setoresParaEnvio(setores), itens: paraEnvio(items) },
          {
            onSuccess: (m) => {
              toast.success(m.versaoAtual.numero > template.versaoAtual.numero ? `Checklist atualizado — versão ${m.versaoAtual.numero} (os já preenchidos não mudam)` : 'Checklist atualizado');
              onDone();
            },
            onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar checklist'),
          },
        );
      }}
      className="space-y-3"
    >
      <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle} />
      <SetoresSelect {...setores} onChange={(v) => setSetores({ ...setores, ...v })} />
      <ChecklistItemsEditor items={items} setItems={setItems} />
      <div className="flex gap-1.5">
        <button type="submit" disabled={salvar.isPending} className="px-3 py-1.5 rounded-md text-[12px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
          Salvar
        </button>
        <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-md text-[12px]" style={{ color: 'var(--text-2)' }}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** Cadastro de checklists — mesma tela do Deskflow: criar à esquerda, lista com editar/remover à direita. */
export default function ChecklistsConfigPage() {
  const { user } = useAuth();
  const { data: templates, isLoading } = useModelos();
  const salvar = useSalvarModelo();
  const remover = useRemoverModelo();
  const [name, setName] = useState('');
  const [setores, setSetores] = useState<Setores>({ preenche: '', pendencia: '', arquivo: '', estrutura: '' });
  const [items, setItems] = useState<DraftItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);

  function criar(e: React.FormEvent) {
    e.preventDefault();
    salvar.mutate(
      { nome: name, ...setoresParaEnvio(setores), itens: paraEnvio(items) },
      {
        onSuccess: () => {
          toast.success('Checklist criado');
          setName('');
          setItems([]);
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao criar checklist'),
      },
    );
  }

  /** Sem OPs: confirma e exclui. Com OPs: avisa quantas vão junto (só o Admin pode). */
  function excluirModelo(t: Modelo) {
    const comOps = t.totalOps > 0;
    const pergunta = comOps
      ? `"${t.nome}" já foi usado em ${t.totalOps} OP(s).\n\nExcluir o checklist E essas ${t.totalOps} OP(s) (fichas, rodadas, pendências)? Não dá para desfazer.\n\nSe quiser só tirar da recepção, use "Desativar".`
      : `Excluir o checklist "${t.nome}"?`;
    if (!confirm(pergunta)) return;
    remover.mutate(
      { id: t.id, comOps },
      {
        onSuccess: () => toast.success(comOps ? `Checklist e ${t.totalOps} OP(s) excluídos` : 'Checklist removido'),
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao remover checklist'),
      },
    );
  }

  function alternarAtivo(t: Modelo) {
    salvar.mutate(
      { id: t.id, ativo: !t.ativo },
      { onSuccess: () => toast.success(t.ativo ? 'Checklist desativado' : 'Checklist reativado'), onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar') },
    );
  }

  return (
    <AppShell title="Checklists">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={criar} className="p-4 rounded-lg h-fit space-y-3" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Novo checklist
          </h2>
          <div>
            <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
              Nome
            </label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle} />
          </div>
          <SetoresSelect {...setores} onChange={(v) => setSetores({ ...setores, ...v })} />
          <ChecklistItemsEditor items={items} setItems={setItems} />
          <button type="submit" disabled={salvar.isPending} className="w-full py-2 rounded-md text-[13px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
            Criar checklist
          </button>
        </form>

        <div className="lg:col-span-2 space-y-2">
          {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando...</p>}
          {templates?.map((template) => (
            <div
              key={template.id}
              data-testid={`checklist-row-${template.nome}`}
              className="p-3 rounded-lg"
              style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', opacity: template.ativo ? 1 : 0.55 }}
            >
              {editingId === template.id ? (
                <EditChecklistForm template={template} onDone={() => setEditingId(null)} onCancel={() => setEditingId(null)} />
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] font-medium" style={{ color: 'var(--text-1)' }}>
                        {template.nome}
                        {!template.ativo && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
                            desativado
                          </span>
                        )}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                        {template.setorPreenchimento.name} preenche · conferência → {template.setorPendencia.name} · {template.versaoAtual.itens.length} itens de conferência · {template.totalOps} OP(s) · v
                        {template.versaoAtual.numero}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setEditingId(template.id)} title="Editar" className="w-7 h-7 flex items-center justify-center rounded" style={{ color: 'var(--text-3)' }}>
                        <i className="ri-pencil-line" />
                      </button>
                      <button
                        type="button"
                        onClick={() => alternarAtivo(template)}
                        title={template.ativo ? 'Desativar' : 'Reativar'}
                        className="w-7 h-7 flex items-center justify-center rounded"
                        style={{ color: template.ativo ? 'var(--c-warn)' : 'var(--accent)' }}
                      >
                        <i className={template.ativo ? 'ri-forbid-line' : 'ri-check-line'} />
                      </button>
                      {user?.role === 'ADMIN' && (
                      <button
                        type="button"
                        title="Remover"
                        onClick={() => excluirModelo(template)}
                        className="w-7 h-7 flex items-center justify-center rounded"
                        style={{ color: 'var(--c-err)' }}
                      >
                        <i className="ri-delete-bin-line" />
                      </button>
                      )}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-0.5">
                    {template.versaoAtual.itens.map((item) => (
                      <li key={item.id} className="text-[12px]" style={{ color: 'var(--text-2)' }}>
                        · {item.rotulo}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
