import type { Rotulo } from './rotulos';
import type { Alteracao, CanalAlteracao, StatusAlteracao } from './types';

export const STATUS_ALTERACAO: Record<StatusAlteracao, Rotulo> = {
  RECEBIDA: { texto: 'Recebida', cor: 'var(--accent)', icone: 'ri-inbox-line' },
  EM_EXECUCAO: { texto: 'Em execução', cor: 'var(--c-warn)', icone: 'ri-tools-line' },
  CONCLUIDA: { texto: 'Concluída', cor: 'var(--c-success)', icone: 'ri-checkbox-circle-line' },
  CANCELADA: { texto: 'Cancelada', cor: 'var(--c-err)', icone: 'ri-close-circle-line' },
  SUBSTITUIDA: { texto: 'Substituída', cor: 'var(--text-3)', icone: 'ri-swap-line' },
};

export const CANAL_ALTERACAO: Record<CanalAlteracao, { texto: string; icone: string }> = {
  EMAIL: { texto: 'E-mail', icone: 'ri-mail-line' },
  WHATSAPP: { texto: 'WhatsApp', icone: 'ri-whatsapp-line' },
  LINK: { texto: 'Link / FTP', icone: 'ri-links-line' },
  PESSOALMENTE: { texto: 'Pessoalmente', icone: 'ri-user-line' },
  OUTRO: { texto: 'Outro', icone: 'ri-more-line' },
};

/** Alerta do quadro: verde até metade do limite, amarelo depois, vermelho passado o limite. */
export type NivelAlerta = 'ok' | 'atencao' | 'atrasada';

/** Tempo que a alteração está esperando alguém assumir (recebidas) — o que dispara o alerta. */
export function nivelAlerta(a: Pick<Alteracao, 'status' | 'recebidaEm'>, agora: number, limiteHoras: number): NivelAlerta {
  if (a.status !== 'RECEBIDA') return 'ok';
  const horas = (agora - new Date(a.recebidaEm).getTime()) / 3_600_000;
  if (horas >= limiteHoras) return 'atrasada';
  if (horas >= limiteHoras / 2) return 'atencao';
  return 'ok';
}

export const COR_ALERTA: Record<NivelAlerta, { borda: string; fundo: string; texto: string }> = {
  ok: { borda: 'var(--border)', fundo: 'var(--bg-1)', texto: 'var(--text-3)' },
  atencao: { borda: 'var(--c-warn)', fundo: 'var(--c-warn-dim)', texto: 'var(--c-warn)' },
  atrasada: { borda: 'var(--c-err)', fundo: 'var(--c-err-dim)', texto: 'var(--c-err)' },
};

/** "2 h 15 min", "3 d 4 h" */
export function duracao(desde: string, ate: number | string = Date.now()): string {
  const fim = typeof ate === 'string' ? new Date(ate).getTime() : ate;
  const min = Math.max(0, Math.floor((fim - new Date(desde).getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** datetime-local (hora local) ↔ ISO */
export function agoraLocal(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
