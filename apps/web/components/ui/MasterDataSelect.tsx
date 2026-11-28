'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMasterData } from '@/lib/hooks';
import { api } from '@/lib/api';
import type { MasterDataCategory } from '@/lib/types';

/** Seletor do Banco Mestre com "+ Adicionar novo..." (igual ao Deskflow). */
export default function MasterDataSelect({
  category,
  value,
  onChange,
  label,
  disabled,
}: {
  category: MasterDataCategory;
  value?: string | null;
  onChange: (id: string | undefined) => void;
  label?: string;
  disabled?: boolean;
}) {
  const { data: items } = useMasterData(category);
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const createMutation = useMutation({
    mutationFn: () => api.post<{ id: string }>('/master-data', { category, name: newName }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['master-data'] });
      onChange(created.id);
      setCreating(false);
      setNewName('');
    },
  });

  return (
    <div>
      {label && (
        <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
          {label}
        </label>
      )}
      {!creating ? (
        <select
          aria-label={label}
          disabled={disabled}
          value={value ?? ''}
          onChange={(e) => {
            if (e.target.value === '__new__') {
              setCreating(true);
              return;
            }
            onChange(e.target.value || undefined);
          }}
          className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
        >
          <option value="">Selecione...</option>
          {items?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value="__new__">+ Adicionar novo...</option>
        </select>
      ) : (
        <div className="flex gap-1">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome do novo item"
            className="flex-1 px-2 py-1.5 rounded-md text-[12px] outline-none"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
          />
          <button type="button" onClick={() => newName.trim() && createMutation.mutate()} className="px-2 rounded-md text-[12px]" style={{ background: 'var(--accent)', color: '#00131c' }}>
            OK
          </button>
          <button type="button" onClick={() => setCreating(false)} style={{ color: 'var(--text-3)' }}>
            <i className="ri-close-line" />
          </button>
        </div>
      )}
    </div>
  );
}
