'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useAcessosDoUsuario, useDefinirAcessos, useSectors } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import type { ManagedUser, NivelAcessoSetor } from '@/lib/types';

type Escolha = NivelAcessoSetor | 'NENHUM';

const OPCOES: { valor: Escolha; rotulo: string; icone: string }[] = [
  { valor: 'NENHUM', rotulo: 'Nenhum', icone: 'ri-forbid-line' },
  { valor: 'VISUALIZAR', rotulo: 'Visualizar', icone: 'ri-eye-line' },
  { valor: 'EXECUTAR', rotulo: 'Executar', icone: 'ri-play-circle-line' },
];

/** Em quais setores (além do próprio) o usuário vê ou age. Admin e Gestor têm acesso total. */
export default function AcessosSetorEditor({ user, onClose }: { user: ManagedUser; onClose: () => void }) {
  const { data: setores } = useSectors();
  const { data: atual } = useAcessosDoUsuario(user.id);
  const definir = useDefinirAcessos();
  // null = ainda não mexeu: mostra o salvo (calculado, não copiado pro estado)
  const [editado, setEditado] = useState<Record<string, Escolha> | null>(null);

  const salvo: Record<string, Escolha> = Object.fromEntries((atual?.acessos ?? []).map((a) => [a.sectorId, a.nivel]));
  const escolhas = editado ?? salvo;
  const escolha = (sectorId: string): Escolha => escolhas[sectorId] ?? 'NENHUM';

  if (atual?.acessoTotal) {
    return (
      <div className="mt-2 p-2.5 rounded-md text-[12px] flex items-center justify-between" style={{ background: 'var(--bg-2)', color: 'var(--text-2)' }}>
        Administrador e Gestor agem em todos os setores.
        <button type="button" onClick={onClose} className="text-[11px] px-2 py-1 rounded-md" style={{ border: '1px solid var(--border)' }}>
          Fechar
        </button>
      </div>
    );
  }

  function salvar() {
    const acessos = Object.entries(escolhas)
      .filter(([sectorId, nivel]) => nivel !== 'NENHUM' && sectorId !== user.sectorId)
      .map(([sectorId, nivel]) => ({ sectorId, nivel: nivel as NivelAcessoSetor }));
    definir.mutate(
      { userId: user.id, acessos },
      {
        onSuccess: () => {
          toast.success('Acessos salvos');
          onClose();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar acessos'),
      },
    );
  }

  return (
    <div className="mt-2 rounded-md" style={{ border: '1px solid var(--border)' }} data-acessos-usuario={user.name}>
      <p className="px-3 pt-2.5 pb-1 text-[11px]" style={{ color: 'var(--text-3)' }}>
        Visualizar = acompanha checklists e pendências do setor. Executar = preenche checklists e decide pendências do setor.
      </p>
      {setores?.map((s) => {
        const proprio = s.id === user.sectorId;
        return (
          <div key={s.id} data-setor={s.name} className="flex items-center justify-between gap-3 px-3 py-1.5" style={{ borderTop: '1px solid var(--border)' }}>
            <span className="text-[12px] truncate" style={{ color: 'var(--text-1)' }}>
              {s.name}
              {proprio && (
                <span className="ml-1.5 text-[10px]" style={{ color: 'var(--text-3)' }}>
                  (setor dele)
                </span>
              )}
            </span>
            <div className="flex gap-1 shrink-0">
              {OPCOES.map((o) => {
                const ativo = proprio ? o.valor === 'EXECUTAR' : escolha(s.id) === o.valor;
                return (
                  <button
                    key={o.valor}
                    type="button"
                    disabled={proprio}
                    onClick={() => setEditado({ ...escolhas, [s.id]: o.valor })}
                    className="text-[11px] px-2 py-1 rounded-md flex items-center gap-1 whitespace-nowrap disabled:cursor-not-allowed"
                    style={{
                      background: ativo ? (o.valor === 'NENHUM' ? 'var(--bg-2)' : 'var(--accent)') : 'transparent',
                      color: ativo ? (o.valor === 'NENHUM' ? 'var(--text-2)' : 'white') : 'var(--text-3)',
                      border: '1px solid var(--border)',
                      opacity: proprio && !ativo ? 0.4 : 1,
                    }}
                  >
                    <i className={o.icone} /> {o.rotulo}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="flex gap-1.5 px-3 py-2" style={{ borderTop: '1px solid var(--border)' }}>
        <button onClick={salvar} disabled={definir.isPending} className="px-2.5 py-1 rounded-md text-[11px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
          Salvar
        </button>
        <button onClick={onClose} className="px-2.5 py-1 rounded-md text-[11px]" style={{ border: '1px solid var(--border)', color: 'var(--text-2)' }}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
