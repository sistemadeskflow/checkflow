'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import { BotaoPrimario, Campo, cartaoStyle, inputClasse, inputStyle } from '@/components/ui/form';
import { useSectors } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';

/** O que cada setor faz com o cliente (só quem executa no setor). */
const MARCA = {
  avisaCliente: {
    texto: 'Avisa o cliente',
    icone: 'ri-phone-line',
    dica: 'Mostra "Marcar como avisado" nos cards deste setor no quadro de conferência',
  },
  marcaServicos: {
    texto: 'Marca serviços realizados',
    icone: 'ri-checkbox-multiple-line',
    dica: 'Quem executa neste setor tica, na página da OP, que a prova montada, o InSite… foram feitos',
  },
  gerenciaArquivos: {
    texto: 'Mexe nos arquivos da revisão',
    icone: 'ri-folder-settings-line',
    dica: 'Quem executa neste setor cria a pasta da revisão na rede, envia e apaga arquivos dela',
  },
  registraAprovacao: {
    texto: 'Registra aprovação do cliente',
    icone: 'ri-shield-check-line',
    dica: 'Quem executa neste setor pode registrar, na página da OP, que o cliente aprovou os arquivos',
  },
} as const;

export default function SetoresPage() {
  const { user } = useAuth();
  const { data: sectors, isLoading } = useSectors();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const invalidar = () => queryClient.invalidateQueries({ queryKey: ['sectors'] });

  const createMutation = useMutation({
    mutationFn: () => api.post('/sectors', { name, description: description || undefined, order: (sectors?.length ?? 0) + 1 }),
    onSuccess: () => {
      toast.success('Setor criado');
      setName('');
      setDescription('');
      invalidar();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao criar setor'),
  });

  const aprovacaoMutation = useMutation({
    mutationFn: ({ id, campo, valor }: { id: string; campo: keyof typeof MARCA; valor: boolean }) =>
      api.patch(`/sectors/${id}`, { [campo]: valor }),
    onSuccess: (_, { campo, valor }) => {
      toast.success(`${MARCA[campo].texto}: ${valor ? 'sim' : 'não'}`);
      invalidar();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar'),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/sectors/${id}`),
    onSuccess: () => {
      toast.success('Setor removido');
      invalidar();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao remover setor'),
  });

  return (
    <AppShell title="Setores">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="p-4 rounded-lg h-fit space-y-3"
          style={cartaoStyle}
        >
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Novo setor
          </h2>
          <Campo rotulo="Nome">
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClasse} style={inputStyle} />
          </Campo>
          <Campo rotulo="Descrição">
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClasse} style={inputStyle} />
          </Campo>
          <BotaoPrimario type="submit" disabled={createMutation.isPending} className="w-full">
            Adicionar
          </BotaoPrimario>
        </form>

        <div className="lg:col-span-2 space-y-2">
          {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
          {sectors?.map((sector) => (
            <div key={sector.id} data-testid={`setor-row-${sector.name}`} className="p-3 rounded-lg flex items-center justify-between" style={cartaoStyle}>
              <div>
                <div className="text-[13px] font-medium" style={{ color: 'var(--text-1)' }}>
                  {sector.name}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                  {sector.description ? `${sector.description} · ` : ''}
                  {sector._count?.users ?? 0} usuários
                </div>
              </div>
              <div className="ml-auto mr-2 flex flex-col gap-1">
                {(['avisaCliente', 'registraAprovacao', 'marcaServicos', 'gerenciaArquivos'] as const).map((campo) => (
                  <label
                    key={campo}
                    className="flex items-center gap-2 text-[12px] cursor-pointer select-none"
                    style={{ color: sector[campo] ? 'var(--c-success)' : 'var(--text-3)' }}
                    title={MARCA[campo].dica}
                  >
                    <input
                      type="checkbox"
                      checked={sector[campo]}
                      disabled={aprovacaoMutation.isPending}
                      onChange={(e) => aprovacaoMutation.mutate({ id: sector.id, campo, valor: e.target.checked })}
                      data-testid={`${campo}-${sector.name}`}
                    />
                    <i className={MARCA[campo].icone} /> {MARCA[campo].texto}
                  </label>
                ))}
              </div>
              {user?.role === 'ADMIN' && (
                <button
                  title="Remover setor"
                  onClick={() => confirm(`Remover o setor "${sector.name}"?`) && removeMutation.mutate(sector.id)}
                  className="w-7 h-7 flex items-center justify-center rounded"
                  style={{ color: 'var(--c-err)' }}
                >
                  <i className="ri-delete-bin-line" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
