'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useAuth } from './auth';
import { getSocket } from './socket';
import type { OrcadoDaOp } from './orcado';
import type { AprovacaoCliente, AprovacoesDaOp, MeioAprovacao, ResultadoAprovacao } from './aprovacao';
import type { PreflightDaOp } from './preflight';
import type { LinhaTempoOp, OpEncontrada } from './linha-tempo';
import type {
  AcaoFluxo,
  Alteracao,
  CanalAlteracao,
  QuadroAlteracoes,
  FichaTecnica,
  MasterDataCategory,
  MasterDataItem,
  AppSettings,
  AuditLogEntry,
  Client,
  ImagemChecklist,
  ItemFila,
  MessageTemplate,
  MessageTemplateTrigger,
  ChecklistDetalhe,
  ChecklistResumo,
  ManagedUser,
  Modelo,
  NivelAcessoSetor,
  Notification,
  PendenciaResumo,
  CanalAviso,
  Role,
  Sector,
  SetorRef,
  StatusChecklist,
} from './types';

// ─── Tempo real ────────────────────────────────────────────────────────────────

/** Liga o WebSocket uma vez (no AppShell): qualquer checklist/pendência que mudar recarrega
 * as listas e, se aberto, o próprio checklist — sem polling. */
export function useTempoReal(ativo: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!ativo) return;
    const socket = getSocket();
    function aoAtualizar({ checklistId }: { checklistId: string }) {
      queryClient.invalidateQueries({ queryKey: ['checklists'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
      queryClient.invalidateQueries({ queryKey: ['alteracoes'] });
      queryClient.invalidateQueries({ queryKey: ['linha-tempo', checklistId] });
      queryClient.invalidateQueries({ queryKey: ['avisos', checklistId] });
    }
    // voltou a conexão (rede, API reiniciada): recarrega o que mudou enquanto estava fora
    let caiu = false;
    let tentar: ReturnType<typeof setTimeout> | undefined;
    function aoConectar() {
      if (caiu) queryClient.invalidateQueries();
      caiu = false;
    }
    function aoCair(motivo: string) {
      caiu = true;
      // recusada pelo servidor: o socket.io não tenta de novo sozinho
      if (motivo === 'io server disconnect') tentar = setTimeout(() => socket.connect(), 5_000);
    }
    socket.on('connect', aoConectar);
    socket.on('disconnect', aoCair);
    function aoNotificar() {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
    socket.on('checklist:atualizado', aoAtualizar);
    socket.on('notification:new', aoNotificar);
    return () => {
      clearTimeout(tentar);
      socket.off('connect', aoConectar);
      socket.off('disconnect', aoCair);
      socket.off('checklist:atualizado', aoAtualizar);
      socket.off('notification:new', aoNotificar);
    };
  }, [ativo, queryClient]);
}

// ─── Checklists ────────────────────────────────────────────────────────────────

export function useFila() {
  return useQuery({ queryKey: ['checklists', 'fila'], queryFn: () => api.get<ItemFila[]>('/checklists/fila'), refetchInterval: 120_000 });
}

export function useChecklists(filtro: { status?: StatusChecklist | ''; q?: string }) {
  const qs = new URLSearchParams();
  if (filtro.status) qs.set('status', filtro.status);
  if (filtro.q?.trim()) qs.set('q', filtro.q.trim());
  const query = qs.toString();
  return useQuery({
    queryKey: ['checklists', filtro.status, filtro.q],
    queryFn: () => api.get<ChecklistResumo[]>(`/checklists${query ? `?${query}` : ''}`),
  });
}

export function useChecklist(id: string) {
  return useQuery({ queryKey: ['checklist', id], queryFn: () => api.get<ChecklistDetalhe>(`/checklists/${id}`) });
}

export interface NovaOp {
  referencia: string;
  clientId: string;
  enderecoRede: string;
  modeloId?: string;
  descricao?: string;
  servicosIds?: string[];
}

export function useAbrirOp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: NovaOp) => api.post<{ id: string; numero: number; referencia: string }>('/checklists', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['checklists'] }),
  });
}

/** Assumir / devolver à fila / concluir — invalidam fila e o próprio checklist. */
function useAcaoChecklist<T>(caminho: (id: string) => string, corpo?: (v: T) => unknown) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...v }: { id: string } & T) => api.post<ChecklistDetalhe>(caminho(id), corpo?.(v as T)),
    onSettled: (_d, _e, v) => {
      queryClient.invalidateQueries({ queryKey: ['checklists'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', v.id] });
    },
  });
}

export const useAssumir = () => useAcaoChecklist<object>((id) => `/checklists/${id}/assumir`);
export const useLiberar = () => useAcaoChecklist<object>((id) => `/checklists/${id}/liberar`);
export const useConcluirChecklist = () =>
  useAcaoChecklist<{ respostas: { itemId: string; valor: string }[]; divergenciasOrcado?: string[]; destinoArquivoId?: string; destinoEstruturaId?: string }>((id) => `/checklists/${id}/concluir`, (v) => v);

/** Muda o "o que realizar" da OP (quem abriu, Admin ou Gestor). */
export function useAlterarServicos(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (servicosIds: string[]) => api.put<ChecklistDetalhe>(`/checklists/${checklistId}/servicos`, { servicosIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checklists'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
    },
  });
}

/** Tica / desmarca um serviço do "O que realizar" como feito. */
export function useServicoRealizado(checklistId: string) {
  const queryClient = useQueryClient();
  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ['checklists'] });
    queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
  };
  const marcar = useMutation({
    mutationFn: ({ servicoId, observacao }: { servicoId: string; observacao?: string }) =>
      api.post(`/checklists/${checklistId}/servicos/${servicoId}/realizado`, { observacao }),
    onSettled: atualizar,
  });
  const desmarcar = useMutation({
    mutationFn: (servicoId: string) => api.delete(`/checklists/${checklistId}/servicos/${servicoId}/realizado`),
    onSettled: atualizar,
  });
  return { marcar, desmarcar };
}

/** Corrige o checklist já concluído (preenchido errado). */
export function useCorrigirChecklist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...dados }: { id: string; ficha: Record<string, unknown>; respostas: { itemId: string; valor: string }[]; motivo: string; divergenciasOrcado?: string[] }) =>
      api.put<ChecklistDetalhe>(`/checklists/${id}/correcao`, dados),
    onSettled: (_d, _e, v) => {
      queryClient.invalidateQueries({ queryKey: ['checklists'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', v.id] });
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
    },
  });
}

export function useNotifyClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ checklistId, ...data }: { checklistId: string; channel: 'EMAIL' | 'WHATSAPP'; contactId?: string; subject?: string; message: string }) =>
      api.post(`/checklists/${checklistId}/notify-client`, data),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ['checklist', v.checklistId] });
      queryClient.invalidateQueries({ queryKey: ['avisos', v.checklistId] });
    },
  });
}

export function useAvisosEnviados(checklistId: string) {
  return useQuery({ queryKey: ['avisos', checklistId], queryFn: () => api.get<AuditLogEntry[]>(`/checklists/${checklistId}/avisos`) });
}

export function useSalvarFicha(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: Record<string, unknown>) => api.put<FichaTecnica>(`/checklists/${checklistId}/ficha`, dados),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] }),
  });
}

export function useExcluirChecklist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirmar }: { id: string; confirmar: boolean }) => api.delete(`/checklists/${id}${confirmar ? '?confirmar=1' : ''}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['checklists'] });
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
      queryClient.invalidateQueries({ queryKey: ['alteracoes'] });
    },
  });
}

export interface UsoDaOp {
  emUso: boolean;
  pessoas: { nome: string; setor: string | null; preenchendo: boolean }[];
  trabalhos: string[];
  setores: SetorRef[];
}

/** Quem está usando a OP agora (só Admin/Gestor) — sempre fresco, consultado ao excluir. */
export function useUsoDaOp(id: string) {
  return useQuery({
    queryKey: ['uso-op', id],
    queryFn: () => api.get<UsoDaOp>(`/checklists/${id}/em-uso`),
    refetchInterval: 3_000,
    staleTime: 0,
    gcTime: 0,
  });
}

/** Diz aos outros que esta tela está na OP (e se está preenchendo); refaz ao reconectar. */
export function usePresencaOp(checklistId: string, preenchendo: boolean) {
  useEffect(() => {
    const socket = getSocket();
    const entrar = () => socket.emit('op:entrar', { checklistId, preenchendo });
    if (socket.connected) entrar();
    socket.on('connect', entrar);
    return () => {
      socket.off('connect', entrar);
      if (socket.connected) socket.emit('op:sair', { checklistId });
    };
  }, [checklistId, preenchendo]);
}

/** A OP aberta nesta tela foi excluída por alguém? */
export function useOpExcluida(checklistId: string) {
  const [excluida, setExcluida] = useState<{ checklistId: string; referencia: string; por: string } | null>(null);
  useEffect(() => {
    const socket = getSocket();
    const ao = (e: { checklistId: string; referencia: string; por: string }) => {
      if (e.checklistId === checklistId) setExcluida(e);
    };
    socket.on('checklist:excluido', ao);
    return () => {
      socket.off('checklist:excluido', ao);
    };
  }, [checklistId]);
  return excluida?.checklistId === checklistId ? excluida : null;
}

// ─── Banco mestre (igual ao Deskflow) ──────────────────────────────────────────

export function useMasterData(category?: MasterDataCategory) {
  return useQuery({
    queryKey: ['master-data', category],
    queryFn: () => api.get<MasterDataItem[]>(`/master-data${category ? `?category=${category}` : ''}`),
    staleTime: 60_000,
  });
}

// ─── Clientes, mensagens e SMTP (iguais ao Deskflow) ───────────────────────────

export function useClients(params: { activeOnly?: boolean } = {}) {
  return useQuery({
    queryKey: ['clients', params.activeOnly],
    queryFn: () => api.get<Client[]>(`/clients${params.activeOnly ? '?activeOnly=true' : ''}`),
  });
}

function useMutacaoClientes<T>(fn: (v: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clients'] }) });
}

type DadosCliente = { name?: string; cnpjCpf?: string; address?: string; observacoes?: string };
type DadosContato = { name: string; role?: string; email?: string; phone?: string; isPrimary?: boolean };

export const useCreateClient = () => useMutacaoClientes((d: DadosCliente) => api.post<Client>('/clients', d));
export const useUpdateClient = () => useMutacaoClientes(({ id, ...d }: DadosCliente & { id: string }) => api.patch<Client>(`/clients/${id}`, d));
export const useDeactivateClient = () => useMutacaoClientes((id: string) => api.patch(`/clients/${id}/deactivate`));
export const useReactivateClient = () => useMutacaoClientes((id: string) => api.patch(`/clients/${id}/reactivate`));
export const useAddClientContact = () =>
  useMutacaoClientes(({ clientId, ...d }: DadosContato & { clientId: string }) => api.post(`/clients/${clientId}/contacts`, d));
export const useUpdateClientContact = () =>
  useMutacaoClientes(({ clientId, id, ...d }: DadosContato & { clientId: string; id: string }) => api.patch(`/clients/${clientId}/contacts/${id}`, d));
export const useRemoveClientContact = () =>
  useMutacaoClientes(({ clientId, id }: { clientId: string; id: string }) => api.delete(`/clients/${clientId}/contacts/${id}`));

export function useMessageTemplates() {
  return useQuery({ queryKey: ['message-templates'], queryFn: () => api.get<MessageTemplate[]>('/message-templates') });
}

function useMutacaoTemplates<T>(fn: (v: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['message-templates'] }) });
}

type DadosTemplate = { name: string; content: string; trigger: MessageTemplateTrigger | null };

export const useCreateMessageTemplate = () => useMutacaoTemplates((d: DadosTemplate) => api.post('/message-templates', d));
export const useUpdateMessageTemplate = () =>
  useMutacaoTemplates(({ id, ...d }: DadosTemplate & { id: string }) => api.patch(`/message-templates/${id}`, d));
export const useDeleteMessageTemplate = () => useMutacaoTemplates((id: string) => api.delete(`/message-templates/${id}`));

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api.get<AppSettings>('/settings') });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<AppSettings> & { smtpPass?: string }) => api.patch<AppSettings>('/settings', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),
  });
}
// ─── Pendências ────────────────────────────────────────────────────────────────

export function usePendencias() {
  return useQuery({ queryKey: ['pendencias', 'ativas'], queryFn: () => api.get<PendenciaResumo[]>('/pendencias?ativas=true') });
}

export function useAcoesPendencia(pendenciaId: string | undefined, versao: string | undefined) {
  return useQuery({
    // versão na chave: a pendência mudou → as ações disponíveis mudam
    queryKey: ['pendencias', pendenciaId, 'acoes', versao],
    queryFn: () => api.get<AcaoFluxo[]>(`/pendencias/${pendenciaId}/acoes`),
    enabled: !!pendenciaId,
  });
}

export function useExecutarAcao(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pendenciaId, acaoId, ...body }: { pendenciaId: string; acaoId: string; comentario?: string; dados?: Record<string, string>; versao: string }) =>
      api.post(`/pendencias/${pendenciaId}/acoes/${acaoId}`, body),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
    },
  });
}

/** Repassa a pendência para outro setor (arrastar no quadro). Move o cartão na hora; se a API
 * recusar, o quadro volta ao que estava. */
export function useMoverPendencia() {
  const queryClient = useQueryClient();
  const chave = ['pendencias', 'ativas'];
  return useMutation({
    mutationFn: ({ pendencia, setor, comentario, avisarCliente }: { pendencia: Pick<PendenciaResumo, 'id' | 'atualizadaEm' | 'status' | 'checklistId'>; setor: SetorRef; comentario?: string; avisarCliente?: boolean }) =>
      api.post(`/pendencias/${pendencia.id}/mover`, { setorId: setor.id, comentario, avisarCliente: avisarCliente || undefined, versao: pendencia.atualizadaEm }),
    onMutate: async ({ pendencia, setor, avisarCliente }) => {
      await queryClient.cancelQueries({ queryKey: chave });
      const antes = queryClient.getQueryData<PendenciaResumo[]>(chave);
      // mesma regra da API: marcado = aviso novo; saindo de "aguardando arquivo" = aviso acabou
      const semAviso = { clienteAvisadoEm: null, clienteAvisadoPor: null, clienteAvisadoCanal: null, clienteAvisadoObs: null };
      const aviso = avisarCliente
        ? { avisarClienteDesde: new Date().toISOString(), ...semAviso }
        : pendencia.status === 'AGUARDANDO_ARQUIVO'
          ? { avisarClienteDesde: null, ...semAviso }
          : {};
      queryClient.setQueryData<PendenciaResumo[]>(chave, (lista) =>
        lista?.map((p) => (p.id === pendencia.id ? { ...p, setorAtual: setor, status: 'ABERTA', ...aviso } : p)),
      );
      return { antes };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.antes) queryClient.setQueryData(chave, ctx.antes);
    },
    onSettled: (_d, _e, v) => {
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', v.pendencia.checklistId] });
    },
  });
}

/** "Cliente avisado" na pendência (e desfazer) — barra verde no quadro. */
export function useAvisoCliente() {
  const queryClient = useQueryClient();
  const atualizar = (checklistId: string) => {
    queryClient.invalidateQueries({ queryKey: ['pendencias'] });
    queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
  };
  const marcar = useMutation({
    mutationFn: ({ pendencia, ...dados }: { pendencia: PendenciaResumo; canal: CanalAviso; observacao?: string; aguardarArquivo?: boolean }) =>
      api.post(`/pendencias/${pendencia.id}/cliente-avisado`, { ...dados, versao: pendencia.atualizadaEm }),
    onSettled: (_d, _e, v) => atualizar(v.pendencia.checklistId),
  });
  const desfazer = useMutation({
    mutationFn: (pendencia: PendenciaResumo) => api.post(`/pendencias/${pendencia.id}/cliente-avisado/desfazer`),
    onSettled: (_d, _e, p) => atualizar(p.checklistId),
  });
  return { marcar, desfazer };
}

/** Setores que um setor alcança pelos fluxos (ele mesmo + destinos das ações). */
export function useDestinosDoSetor(setorId: string | undefined) {
  return useQuery({
    queryKey: ['pendencias', 'destinos', setorId],
    queryFn: () => api.get<SetorRef[]>(`/pendencias/destinos/${setorId}`),
    enabled: !!setorId,
  });
}

/** Separar arquivo (cliente) e estrutura (PCP/Comercial): setores possíveis e a ação. */
export function useDestinosSeparar(pendenciaId: string | undefined) {
  return useQuery({
    queryKey: ['pendencias', pendenciaId, 'separar'],
    queryFn: () => api.get<{ setorAtualId: string; setores: SetorRef[]; motivoArquivo: string; motivoEstrutura: string }>(`/pendencias/${pendenciaId}/separar`),
    enabled: !!pendenciaId,
  });
}

export function useSepararPendencia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pendencia, checklistId: _, ...dados }: { pendencia: { id: string; atualizadaEm: string }; checklistId: string; setorArquivoId: string; setorEstruturaId: string; avisarCliente: boolean; comentario?: string; motivoArquivo: string; motivoEstrutura: string }) =>
      api.post<{ estruturaId: string; arquivoId: string }>(`/pendencias/${pendencia.id}/separar`, { ...dados, versao: pendencia.atualizadaEm }),
    onSettled: (_d, _e, v) => {
      queryClient.invalidateQueries({ queryKey: ['pendencias'] });
      queryClient.invalidateQueries({ queryKey: ['checklist', v.checklistId] });
    },
  });
}

/** Recado para o card que está em outro setor, e o "ciente" de quem está com ele. */
export function useRecados(pendenciaId: string, checklistId: string) {
  const queryClient = useQueryClient();
  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ['pendencias'] });
    queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
  };
  const enviar = useMutation({
    mutationFn: (texto: string) => api.post(`/pendencias/${pendenciaId}/recados`, { texto }),
    onSettled: atualizar,
  });
  const ciente = useMutation({
    mutationFn: ({ recadoId, resposta }: { recadoId: string; resposta?: string }) =>
      api.post(`/pendencias/${pendenciaId}/recados/${recadoId}/ciente`, { resposta }),
    onSettled: atualizar,
  });
  return { enviar, ciente };
}

// ─── Modelos e fluxo ───────────────────────────────────────────────────────────

export function useModelos(apenasAtivos = false) {
  return useQuery({ queryKey: ['modelos', apenasAtivos], queryFn: () => api.get<Modelo[]>(`/modelos${apenasAtivos ? '?ativos=true' : ''}`) });
}

export type ModeloEnvio = {
  nome: string;
  descricao?: string;
  setorPreenchimentoId: string;
  setorPendenciaId: string;
  setorArquivoId?: string | null;
  setorEstruturaId?: string | null;
  ativo?: boolean;
  itens: { rotulo: string; tipo: Modelo['versaoAtual']['itens'][number]['tipo']; secao?: string; ordem: number }[];
};

export function useRemoverModelo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, comOps }: { id: string; comOps?: boolean }) => api.delete(`/modelos/${id}${comOps ? '?comOps=true' : ''}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['modelos'] }),
  });
}

export function useSalvarModelo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<ModeloEnvio> & { id?: string }) =>
      id ? api.patch<Modelo>(`/modelos/${id}`, data) : api.post<Modelo>('/modelos', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['modelos'] }),
  });
}

export function useAcoesFluxo() {
  return useQuery({ queryKey: ['fluxo'], queryFn: () => api.get<AcaoFluxo[]>('/fluxo/acoes') });
}

export type AcaoEnvio = Omit<AcaoFluxo, 'id' | 'setorOrigem' | 'setorDestino'>;

export function useSalvarAcao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<AcaoEnvio> & { id?: string }) =>
      id ? api.patch<AcaoFluxo>(`/fluxo/acoes/${id}`, data) : api.post<AcaoFluxo>('/fluxo/acoes', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fluxo'] }),
  });
}

export function useRemoverAcao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/fluxo/acoes/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fluxo'] }),
  });
}

// ─── Cadastros (iguais ao Deskflow) ────────────────────────────────────────────

export function useSectors() {
  return useQuery({ queryKey: ['sectors'], queryFn: () => api.get<Sector[]>('/sectors') });
}

export function useMeusSetores() {
  return useQuery({
    queryKey: ['acessos', 'meus-setores'],
    queryFn: () => api.get<(SetorRef & { nivel: NivelAcessoSetor })[]>('/acessos/meus-setores'),
  });
}

/** Gestão, ou quem executa num setor marcado com a permissão em Configurações › Setores. */
export function usePermissaoSetor(permissao: 'avisaCliente' | 'gerenciaArquivos') {
  const { user } = useAuth();
  const { data: setores } = useSectors();
  const { data: meus } = useMeusSetores();
  if (user?.role === 'ADMIN' || user?.role === 'GESTOR') return true;
  const executo = new Set(meus?.filter((s) => s.nivel === 'EXECUTAR').map((s) => s.id));
  return !!setores?.some((s) => s[permissao] && executo.has(s.id));
}

export function useUsers() {
  return useQuery({ queryKey: ['users'], queryFn: () => api.get<ManagedUser[]>('/users') });
}

type DadosUsuario = { name?: string; email?: string; password?: string; role?: Role; jobTitle?: string; sectorId?: string | null };

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: DadosUsuario) => api.post<ManagedUser>('/users', data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: DadosUsuario & { id: string }) => api.patch<ManagedUser>(`/users/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useDeactivateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<ManagedUser>(`/users/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useReactivateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch<ManagedUser>(`/users/${id}/reactivate`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useResetUserPassword() {
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) => api.patch(`/users/${id}/reset-password`, { password }),
  });
}

export function useChangeOwnPassword() {
  return useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) => api.patch('/auth/change-password', data),
  });
}

export function useAcessosDoUsuario(userId: string) {
  return useQuery({
    queryKey: ['acessos', 'usuario', userId],
    queryFn: () =>
      api.get<{ acessoTotal: boolean; sectorId: string | null; acessos: { sectorId: string; nivel: NivelAcessoSetor }[] }>(
        `/acessos/usuarios/${userId}`,
      ),
  });
}

export function useDefinirAcessos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, acessos }: { userId: string; acessos: { sectorId: string; nivel: NivelAcessoSetor }[] }) =>
      api.put(`/acessos/usuarios/${userId}`, { acessos }),
    onSuccess: (_d, v) => queryClient.invalidateQueries({ queryKey: ['acessos', 'usuario', v.userId] }),
  });
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<Notification[]>('/notifications'),
    // chega via WebSocket (notification:new); o refetch é só rede de segurança
    refetchInterval: 60_000,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.patch('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useAuditLog(params: { skip?: number; take?: number; q?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.skip) qs.set('skip', String(params.skip));
  if (params.take) qs.set('take', String(params.take));
  if (params.q) qs.set('q', params.q);
  const query = qs.toString();
  return useQuery({
    queryKey: ['audit-log', params.skip, params.take, params.q],
    queryFn: () => api.get<{ items: AuditLogEntry[]; total: number }>(`/audit-log${query ? `?${query}` : ''}`),
  });
}

// ─── Prints colados na OP ────────────────────────────────────────────────────────
export function useImagens(checklistId: string, alteracaoId?: string) {
  // dentro de ['checklist', id]: o aviso em tempo real de outra pessoa já atualiza a lista
  return useQuery({
    queryKey: ['checklist', checklistId, 'imagens', alteracaoId ?? 'todas'],
    queryFn: () => api.get<ImagemChecklist[]>(`/checklists/${checklistId}/imagens${alteracaoId ? `?alteracaoId=${alteracaoId}` : ''}`),
  });
}

/** Aprovação do cliente: histórico, situação, registrar e desfazer. */
export function useAprovacoes(checklistId: string) {
  return useQuery({
    queryKey: ['checklist', checklistId, 'aprovacoes'],
    queryFn: () => api.get<AprovacoesDaOp>(`/checklists/${checklistId}/aprovacoes`),
  });
}

export function useAprovacaoCliente(checklistId: string) {
  const queryClient = useQueryClient();
  const atualizar = () => {
    queryClient.invalidateQueries({ queryKey: ['checklist', checklistId] });
    queryClient.invalidateQueries({ queryKey: ['checklists'] });
    queryClient.invalidateQueries({ queryKey: ['pendencias'] });
  };
  const registrar = useMutation({
    mutationFn: (dados: {
      resultado: ResultadoAprovacao;
      meio: MeioAprovacao;
      aprovadoEm?: string;
      aprovadorContatoId?: string;
      aprovadorNome?: string;
      revisao?: number;
      observacao?: string;
    }) => api.post<AprovacaoCliente & { pendenciasEncerradas: number }>(`/checklists/${checklistId}/aprovacoes`, dados),
    onSettled: atualizar,
  });
  const desfazer = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) => api.post(`/checklists/${checklistId}/aprovacoes/${id}/desfazer`, { motivo }),
    onSettled: atualizar,
  });
  return { registrar, desfazer };
}

export function useAdicionarImagem(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: { base64: string; legenda?: string; elemento?: string; alteracaoId?: string; aprovacaoId?: string }) => api.post<ImagemChecklist>(`/checklists/${checklistId}/imagens`, dados),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['checklist', checklistId, 'imagens'] }),
  });
}

export function useRemoverImagem(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (imagemId: string) => api.delete(`/checklists/${checklistId}/imagens/${imagemId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['checklist', checklistId, 'imagens'] }),
  });
}

// ─── Orçado (JDF do Metrics) ─────────────────────────────────────────────────────
export function useOrcado(checklistId: string) {
  return useQuery({ queryKey: ['checklist', checklistId, 'orcado'], queryFn: () => api.get<OrcadoDaOp>(`/checklists/${checklistId}/orcado`) });
}

export function useBuscarOrcado(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<OrcadoDaOp>(`/checklists/${checklistId}/orcado`),
    onSuccess: (dados) => queryClient.setQueryData(['checklist', checklistId, 'orcado'], dados),
  });
}

export function usePreflight(checklistId: string) {
  return useQuery({ queryKey: ['checklist', checklistId, 'preflight'], queryFn: () => api.get<PreflightDaOp>(`/checklists/${checklistId}/preflight`) });
}

export function useImportarPreflight(checklistId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PreflightDaOp>(`/checklists/${checklistId}/preflight`),
    onSuccess: (dados) => queryClient.setQueryData(['checklist', checklistId, 'preflight'], dados),
  });
}

export function useTestarPastaJdf() {
  return useMutation({
    mutationFn: (pasta: string) =>
      api.post<{ pasta: string; acessivel: boolean; arquivos: number; exemplo: string | null; erro?: string }>('/settings/testar-pasta-jdf', { pasta }),
  });
}

// ─── Alterações do cliente (REV1, REV2…) ────────────────────────────────────────
export function useQuadroAlteracoes() {
  return useQuery({ queryKey: ['alteracoes', 'quadro'], queryFn: () => api.get<QuadroAlteracoes>('/alteracoes/quadro') });
}

export interface FiltroHistoricoAlteracoes {
  q?: string;
  de?: string;
  ate?: string;
  status?: 'CONCLUIDA' | 'CANCELADA' | 'SUBSTITUIDA';
}

/** Histórico do quadro: alterações encerradas, com filtro. */
export function useHistoricoAlteracoes(filtro: FiltroHistoricoAlteracoes) {
  const params = new URLSearchParams(Object.entries(filtro).filter((e): e is [string, string] => !!e[1]));
  return useQuery({
    queryKey: ['alteracoes', 'historico', filtro],
    queryFn: () => api.get<Alteracao[]>(`/alteracoes/historico?${params.toString()}`),
    placeholderData: (anterior) => anterior,
  });
}

export function useAlteracoesDaOp(checklistId: string | undefined) {
  return useQuery({
    queryKey: ['alteracoes', 'op', checklistId],
    queryFn: () => api.get<Alteracao[]>(`/checklists/${checklistId}/alteracoes`),
    enabled: !!checklistId,
  });
}

export interface NovaAlteracao {
  checklistId: string;
  recebidaEm?: string;
  canal: CanalAlteracao;
  enderecoRede?: string;
  observacao?: string;
  substituiAnteriores?: boolean;
  itens?: { paginas?: string; descricao: string }[];
}

export function useRegistrarAlteracao() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: NovaAlteracao) => api.post<Alteracao>('/alteracoes', dados),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['alteracoes'] }),
  });
}

type ItemExecucao = { id: string; feito: boolean; nota?: string };

/** Assumir / devolver / salvar progresso / concluir / cancelar uma alteração. */
export function useAcaoAlteracao() {
  const queryClient = useQueryClient();
  const depois = { onSettled: () => queryClient.invalidateQueries({ queryKey: ['alteracoes'] }) };
  return {
    assumir: useMutation({ mutationFn: (id: string) => api.post<Alteracao>(`/alteracoes/${id}/assumir`), ...depois }),
    liberar: useMutation({ mutationFn: (id: string) => api.post<Alteracao>(`/alteracoes/${id}/liberar`), ...depois }),
    progresso: useMutation({ mutationFn: ({ id, itens }: { id: string; itens: ItemExecucao[] }) => api.put<Alteracao>(`/alteracoes/${id}/progresso`, { itens }), ...depois }),
    concluir: useMutation({
      mutationFn: ({ id, ...dados }: { id: string; itens: ItemExecucao[]; resultado: string }) => api.post<Alteracao>(`/alteracoes/${id}/concluir`, dados),
      ...depois,
    }),
    cancelar: useMutation({ mutationFn: ({ id, motivo }: { id: string; motivo: string }) => api.post<Alteracao>(`/alteracoes/${id}/cancelar`, { motivo }), ...depois }),
  };
}

// ─── Linha do tempo da OP ───────────────────────────────────────────────────

export function useBuscaLinhaTempo(op: string) {
  const termo = op.trim();
  return useQuery({
    queryKey: ['linha-tempo', 'busca', termo],
    queryFn: () => api.get<OpEncontrada[]>(`/linha-tempo?op=${encodeURIComponent(termo)}`),
    enabled: termo.length >= 2,
  });
}

export function useLinhaTempo(id: string | null) {
  return useQuery({
    queryKey: ['linha-tempo', id],
    queryFn: () => api.get<LinhaTempoOp>(`/linha-tempo/${id}`),
    enabled: !!id,
  });
}
