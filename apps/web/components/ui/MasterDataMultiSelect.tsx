'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMasterData } from '@/lib/hooks';
import { api } from '@/lib/api';
import type { MasterDataCategory, MasterDataItem } from '@/lib/types';

/**
 * Seleção múltipla do Banco Mestre em "chips". O menu fica ABERTO enquanto a pessoa marca
 * várias opções (cada clique liga/desliga sem fechar); fecha em "Concluir", clicando fora,
 * com Esc, ou sozinho quando não sobra nada para escolher.
 */
export default function MasterDataMultiSelect({
  category,
  values,
  onChange,
  label,
  disabled,
  semRotulo,
}: {
  category: MasterDataCategory;
  values: string[];
  onChange: (ids: string[]) => void;
  label?: string;
  disabled?: boolean;
  /** `label` só para leitores de tela (quem usa já mostra o próprio rótulo) */
  semRotulo?: boolean;
}) {
  const { data: items } = useMasterData(category);
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  const createMutation = useMutation({
    mutationFn: () => api.post<{ id: string }>('/master-data', { category, name: newName }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['master-data'] });
      onChange([...values, created.id]);
      setNewName('');
    },
  });

  // fecha clicando fora ou com Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const selectedItems = (items ?? []).filter((i) => values.includes(i.id));

  function alternar(id: string) {
    const next = values.includes(id) ? values.filter((v) => v !== id) : [...values, id];
    onChange(next);
    // marcou tudo o que havia para marcar: fecha sozinho
    if (items && next.length >= items.length) setAberto(false);
  }

  return (
    <div>
      {label && !semRotulo && (
        <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
          {label}
        </label>
      )}
      <div className="flex flex-wrap gap-1 mb-1">
        {selectedItems.map((item: MasterDataItem) => (
          <span key={item.id} className="text-[11px] px-2 py-0.5 rounded-full flex items-center gap-1" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
            {item.colorHex && <span className="w-2 h-2 rounded-full" style={{ background: item.colorHex }} />}
            {item.name}
            {!disabled && (
              <button type="button" aria-label={`Remover ${item.name}`} onClick={() => onChange(values.filter((v) => v !== item.id))}>
                <i className="ri-close-line" />
              </button>
            )}
          </span>
        ))}
        {disabled && selectedItems.length === 0 && (
          <span className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            —
          </span>
        )}
      </div>
      {!disabled && (
        <div className="flex gap-1">
          <div ref={caixa} className="relative flex-1 min-w-0">
            <button
              type="button"
              aria-label={label}
              aria-expanded={aberto}
              onClick={() => setAberto((v) => !v)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-[12px] outline-none text-left"
              style={{ background: 'var(--bg-2)', border: `1px solid ${aberto ? 'var(--accent)' : 'var(--border)'}`, color: 'var(--text-1)' }}
            >
              <span className="truncate">{selectedItems.length ? `${selectedItems.length} selecionada(s)` : 'Adicionar...'}</span>
              <i className={aberto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} style={{ color: 'var(--text-3)' }} />
            </button>
            {aberto && (
              <div
                role="listbox"
                aria-multiselectable="true"
                className="absolute z-30 left-0 right-0 mt-1 rounded-md shadow-lg overflow-hidden"
                style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
              >
                <div className="max-h-56 overflow-y-auto py-1">
                  {items?.length === 0 && (
                    <p className="px-3 py-2 text-[11px]" style={{ color: 'var(--text-3)' }}>
                      Nenhum item cadastrado — use &quot;Novo...&quot;
                    </p>
                  )}
                  {items?.map((item) => {
                    const marcado = values.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={marcado}
                        onClick={() => alternar(item.id)}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-left"
                        style={{ background: marcado ? 'var(--accent-dim)' : 'transparent', color: 'var(--text-1)' }}
                      >
                        <i className={marcado ? 'ri-checkbox-line' : 'ri-checkbox-blank-line'} style={{ color: marcado ? 'var(--accent)' : 'var(--text-3)' }} />
                        {item.colorHex && <span className="w-3 h-3 rounded-full shrink-0" style={{ background: item.colorHex, border: '1px solid var(--border)' }} />}
                        {item.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end px-2 py-1.5" style={{ borderTop: '1px solid var(--border)' }}>
                  <button type="button" onClick={() => setAberto(false)} className="px-2.5 py-1 rounded-md text-[11px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
                    Concluir
                  </button>
                </div>
              </div>
            )}
          </div>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            // dentro de formulário, Enter aqui cadastra o item — não envia o formulário inteiro
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (newName.trim()) createMutation.mutate();
            }}
            aria-label={label ? `Novo item em ${label}` : 'Novo item'}
            placeholder="Novo..."
            className="w-20 px-2 py-1.5 rounded-md text-[12px] outline-none"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
          />
          <button type="button" onClick={() => newName.trim() && createMutation.mutate()} className="px-2 rounded-md text-[12px]" style={{ background: 'var(--accent)', color: '#00131c' }}>
            +
          </button>
        </div>
      )}
    </div>
  );
}
