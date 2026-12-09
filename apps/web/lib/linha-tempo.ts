import type { PartePendencia, StatusChecklist } from './types';

export type TipoEvento = 'OP' | 'RODADA' | 'PENDENCIA' | 'ALTERACAO' | 'APROVACAO' | 'CORRECAO' | 'RECADO' | 'REGISTRO';

export interface EventoLinha {
  em: string;
  tipo: TipoEvento;
  titulo: string;
  detalhe?: string | null;
  autor?: string | null;
  setor?: string | null;
  parte?: PartePendencia;
}

export interface EtapaLinha {
  tipo: TipoEvento;
  titulo: string;
  setor: string | null;
  quem?: string | null;
  inicio: string;
  fim: string | null;
  duracaoMs: number;
  parte?: PartePendencia;
}

export interface LinhaTempoOp {
  op: {
    id: string;
    numero: number | null;
    referencia: string;
    cliente: string | null;
    status: StatusChecklist | 'EXCLUIDA';
    excluidaEm: string | null;
  };
  inicio: string | null;
  fim: string | null;
  totalMs: number;
  eventos: EventoLinha[];
  etapas: EtapaLinha[];
  porSetor: { setor: string; duracaoMs: number; etapas: number }[];
}

export interface OpEncontrada {
  id: string;
  referencia: string;
  cliente: string | null;
  status: StatusChecklist | 'EXCLUIDA';
  criadoEm: string | null;
  excluidaEm: string | null;
}

export const TIPO_EVENTO: Record<TipoEvento, { icone: string; cor: string; texto: string }> = {
  OP: { icone: 'ri-briefcase-line', cor: 'var(--accent)', texto: 'OP' },
  RODADA: { icone: 'ri-list-check-3', cor: 'var(--accent)', texto: 'Checklist' },
  PENDENCIA: { icone: 'ri-git-branch-line', cor: 'var(--c-warn)', texto: 'Pendência' },
  ALTERACAO: { icone: 'ri-file-edit-line', cor: 'var(--text-2)', texto: 'Revisão' },
  APROVACAO: { icone: 'ri-shield-check-line', cor: 'var(--c-success)', texto: 'Aprovação' },
  CORRECAO: { icone: 'ri-eraser-line', cor: 'var(--c-err)', texto: 'Correção' },
  RECADO: { icone: 'ri-mail-line', cor: '#8b5cf6', texto: 'Recado' },
  REGISTRO: { icone: 'ri-history-line', cor: 'var(--text-3)', texto: 'Registro' },
};

/** "2 d 3 h", "3 h 20 min", "12 min", "menos de 1 min" */
export function duracao(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** duração que ainda corre (etapa sem fim) recalculada com o relógio da tela */
export const duracaoAtual = (e: { inicio: string; fim: string | null; duracaoMs: number }, agora: number) =>
  e.fim ? e.duracaoMs : Math.max(0, agora - new Date(e.inicio).getTime());
