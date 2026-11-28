import type { CorAcao, EfeitoAcao, Role, StatusChecklist, StatusPendencia, TipoItem } from './types';

export interface Rotulo {
  texto: string;
  cor: string;
  icone: string;
}

export const STATUS_CHECKLIST: Record<StatusChecklist, Rotulo> = {
  EM_PREENCHIMENTO: { texto: 'Em preenchimento', cor: 'var(--accent)', icone: 'ri-edit-2-line' },
  COM_PENDENCIA: { texto: 'Em conferência', cor: 'var(--c-warn)', icone: 'ri-error-warning-line' },
  APROVADO: { texto: 'Aprovado', cor: 'var(--c-success)', icone: 'ri-checkbox-circle-line' },
  CANCELADO: { texto: 'Cancelado', cor: 'var(--c-err)', icone: 'ri-close-circle-line' },
};

export const STATUS_PENDENCIA: Record<StatusPendencia, Rotulo> = {
  ABERTA: { texto: 'Aguardando decisão', cor: 'var(--c-warn)', icone: 'ri-question-line' },
  EM_REVISAO: { texto: 'Em revisão', cor: 'var(--accent)', icone: 'ri-refresh-line' },
  AGUARDANDO_ARQUIVO: { texto: 'Aguardando arquivo', cor: 'var(--c-neutral)', icone: 'ri-file-upload-line' },
  RESOLVIDA: { texto: 'Resolvida', cor: 'var(--c-success)', icone: 'ri-check-double-line' },
  CANCELADA: { texto: 'Cancelada', cor: 'var(--c-err)', icone: 'ri-close-line' },
};

export const TIPO_ITEM: Record<TipoItem, string> = {
  BOOLEAN: 'Sim/Não',
  TEXT: 'Texto',
  STATUS: 'OK/Problema/N-A',
};

/** Texto do token {situacao} no aviso ao cliente. */
export const SITUACAO_CLIENTE: Record<StatusChecklist, string> = {
  EM_PREENCHIMENTO: 'recebido, em conferência',
  COM_PENDENCIA: 'arquivo conferido, em análise com o orçamento',
  APROVADO: 'conferido e aprovado',
  CANCELADO: 'cancelado',
};
export const EFEITO: Record<EfeitoAcao, { texto: string; descricao: string; precisaDestino: boolean }> = {
  ENCAMINHAR: { texto: 'Encaminhar', descricao: 'Passa a pendência para o setor de destino decidir', precisaDestino: true },
  REABRIR_CHECKLIST: { texto: 'Reabrir checklist', descricao: 'Abre nova rodada para o setor de destino refazer o checklist', precisaDestino: true },
  AGUARDAR_ARQUIVO: { texto: 'Aguardar arquivo', descricao: 'Pendência fica no destino esperando arquivo novo', precisaDestino: true },
  ALTERAR_ORCAMENTO: { texto: 'Encaminhar registrando orçamento', descricao: 'Encaminha e grava o nº/valor do orçamento revisado, se informados (chaves orcamentoNumero / orcamentoValor)', precisaDestino: true },
  ACEITAR_DIVERGENCIA: { texto: 'Aprovar', descricao: 'Conferido: aprova o checklist (aceita os problemas apontados)', precisaDestino: false },
  RESOLVER: { texto: 'Resolver', descricao: 'Encerra e aprova (exige nenhum problema em aberto)', precisaDestino: false },
  CANCELAR: { texto: 'Cancelar', descricao: 'Cancela a pendência e o checklist', precisaDestino: false },
};

export const ROLES: Record<Role, string> = {
  ADMIN: 'Administrador',
  GESTOR: 'Gestor',
  USUARIO: 'Usuário',
};

export const COR_ACAO: Record<CorAcao, string> = {
  accent: 'var(--accent)',
  warn: 'var(--c-warn)',
  err: 'var(--c-err)',
  neutral: 'var(--text-2)',
};

/** "há 3 h", "há 2 d" — tempo parado de uma pendência/rodada. */
export function tempoDesde(data: string, agora = Date.now()): string {
  const min = Math.max(0, Math.floor((agora - new Date(data).getTime()) / 60000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} d`;
}

export const dataHora = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
