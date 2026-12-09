import type { Prisma } from '@prisma/client';

/** Para mostrar a situação da aprovação do cliente nas listas: o último registro válido e a REV atual. */
export const SITUACAO_APROVACAO = {
  aprovacoes: {
    where: { desfeitaEm: null },
    orderBy: { registradoEm: 'desc' },
    take: 1,
    select: {
      resultado: true,
      revisao: true,
      aprovadoEm: true,
      meio: true,
      aprovadorNome: true,
    },
  },
  alteracoes: {
    where: { status: { not: 'CANCELADA' } },
    orderBy: { numero: 'desc' },
    take: 1,
    select: { numero: true },
  },
} satisfies Prisma.ChecklistInclude;
