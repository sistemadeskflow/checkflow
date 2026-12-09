import { ResultadoAprovacao } from '@prisma/client';

/**
 * Situação da aprovação do cliente na OP:
 * - SEM_APROVACAO: ninguém registrou ainda;
 * - APROVADO / APROVADO_RESSALVA / REPROVADO: o último registro válido, da versão atual;
 * - NOVA_REV: o último registro é de uma versão anterior — chegou REV nova, precisa aprovar de novo.
 */
export type EstadoAprovacao = 'SEM_APROVACAO' | ResultadoAprovacao | 'NOVA_REV';

export function situacaoAprovacao(
  ultima: { resultado: ResultadoAprovacao; revisao: number } | null | undefined,
  revisaoAtual: number,
): EstadoAprovacao {
  if (!ultima) return 'SEM_APROVACAO';
  if (ultima.revisao < revisaoAtual) return 'NOVA_REV';
  return ultima.resultado;
}

/** "arquivo original" / "REV 2" */
export const nomeVersao = (revisao: number) =>
  revisao ? `REV ${revisao}` : 'arquivo original';
