'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import { useMasterData } from '@/lib/hooks';
import { api, ApiError } from '@/lib/api';
import type { MasterDataCategory } from '@/lib/types';

const CATEGORIAS: { value: MasterDataCategory; texto: string; icone: string }[] = [
  { value: 'COR', texto: 'Cores', icone: 'ri-palette-line' },
  { value: 'ENCADERNACAO', texto: 'Encadernação', icone: 'ri-book-2-line' },
  { value: 'VERNIZ', texto: 'Verniz', icone: 'ri-drop-line' },
  { value: 'RELEVO', texto: 'Relevo', icone: 'ri-stack-line' },
  { value: 'FACA_ESPECIAL', texto: 'Faca Especial', icone: 'ri-scissors-cut-line' },
  { value: 'SERVICO', texto: 'Serviços / Provas', icone: 'ri-task-line' },
];

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };

/** Banco Mestre (como no Deskflow): opções reutilizadas pela ficha técnica. */
export default function BancoMestrePage() {
  const [category, setCategory] = useState<MasterDataCategory>('COR');
  const { data: items, isLoading } = useMasterData(category);
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [colorHex, setColorHex] = useState('#000000');
  const invalidar = () => queryClient.invalidateQueries({ queryKey: ['master-data'] });

  const createMutation = useMutation({
    mutationFn: () => api.post('/master-data', { category, name, colorHex: category === 'COR' ? colorHex : undefined }),
    onSuccess: () => {
      toast.success('Item adicionado');
      setName('');
      invalidar();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao adicionar'),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/master-data/${id}`),
    onSuccess: () => {
      toast.success('Item removido');
      invalidar();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao remover'),
  });

  return (
    <AppShell title="Banco Mestre">
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {CATEGORIAS.map((c) => (
          <button
            key={c.value}
            onClick={() => setCategory(c.value)}
            className="px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5"
            style={{
              background: category === c.value ? 'var(--accent-dim)' : 'var(--bg-1)',
              color: category === c.value ? 'var(--accent)' : 'var(--text-2)',
              border: `1px solid ${category === c.value ? 'var(--accent)' : 'var(--border)'}`,
            }}
          >
            <i className={c.icone} /> {c.texto}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="p-4 rounded-lg h-fit space-y-3"
          style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Novo item
          </h2>
          <div>
            <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
              Nome
            </label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-md text-[13px] outline-none" style={inputStyle} />
          </div>
          {category === 'COR' && (
            <div>
              <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
                Cor (hex)
              </label>
              <div className="flex gap-2">
                <input type="color" value={colorHex} onChange={(e) => setColorHex(e.target.value)} className="w-10 h-9 rounded-md" />
                <input value={colorHex} onChange={(e) => setColorHex(e.target.value)} className="flex-1 px-3 py-2 rounded-md text-[13px] outline-none font-mono" style={inputStyle} />
              </div>
            </div>
          )}
          <button type="submit" disabled={createMutation.isPending} className="w-full py-2 rounded-md text-[13px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
            Adicionar
          </button>
        </form>

        <div className="lg:col-span-2 space-y-2">
          {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando...</p>}
          {items?.map((item) => (
            <div key={item.id} className="p-3 rounded-lg flex items-center justify-between" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
              <div className="flex items-center gap-2">
                {item.colorHex && <span className="w-4 h-4 rounded-full" style={{ background: item.colorHex, border: '1px solid var(--border)' }} />}
                <span className="text-[13px]" style={{ color: 'var(--text-1)' }}>
                  {item.name}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>
                  Usado {item.usageCount}x
                </span>
              </div>
              <button
                onClick={() => confirm(`Remover "${item.name}"?`) && removeMutation.mutate(item.id)}
                title="Remover"
                className="w-7 h-7 flex items-center justify-center rounded"
                style={{ color: 'var(--c-err)' }}
              >
                <i className="ri-delete-bin-line" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
