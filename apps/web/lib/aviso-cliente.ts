import type { CanalAviso, PendenciaResumo } from './types';

/** Aviso ao cliente no quadro de pendências: cor da barra do card e texto. */

export const CANAL_AVISO: Record<CanalAviso, { rotulo: string; icone: string; frase: string }> = {
  TELEFONE: { rotulo: 'Telefone', icone: 'ri-phone-line', frase: 'telefone' },
  EMAIL: { rotulo: 'E-mail', icone: 'ri-mail-line', frase: 'e-mail' },
  WHATSAPP: { rotulo: 'WhatsApp', icone: 'ri-whatsapp-line', frase: 'WhatsApp' },
  PESSOALMENTE: { rotulo: 'Pessoalmente', icone: 'ri-user-voice-line', frase: 'pessoalmente' },
  OUTRO: { rotulo: 'Outro', icone: 'ri-more-line', frase: 'outro meio' },
};

/** sem configuração: mesmo padrão do alerta de alterações */
export const HORAS_ALERTA_PADRAO = 3;

export type EstadoAviso = 'AVISADO' | 'AVISAR' | 'ATRASADO';

export const COR_AVISO: Record<EstadoAviso, string> = {
  AVISADO: 'var(--c-success)',
  AVISAR: 'var(--c-warn)',
  ATRASADO: 'var(--c-err)',
};

/**
 * Verde = cliente avisado; laranja = há problema a avisar; vermelho = a avisar há mais de
 * `horas`; null = conferência interna, nada a avisar (sem barra).
 */
export function estadoAviso(p: Pick<PendenciaResumo, 'avisarClienteDesde' | 'clienteAvisadoEm'>, agora: number, horas: number): EstadoAviso | null {
  if (p.clienteAvisadoEm) return 'AVISADO';
  if (!p.avisarClienteDesde) return null;
  return agora - new Date(p.avisarClienteDesde).getTime() > horas * 3600_000 ? 'ATRASADO' : 'AVISAR';
}
