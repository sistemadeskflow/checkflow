import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Abre a próxima rodada de um checklist para o setor informado. Já nasce com as respostas
 * da rodada anterior copiadas (quem revisa só corrige o que mudou); sem rodada anterior,
 * nasce com respostas vazias para todos os itens da versão do modelo.
 * Usado na criação do checklist e pelos efeitos de pendência (revisão / arquivo novo).
 */
export async function abrirRodada(
  tx: Prisma.TransactionClient,
  checklistId: string,
  setorId: string,
  motivo: string,
) {
  const checklist = await tx.checklist.findUniqueOrThrow({
    where: { id: checklistId },
    select: {
      versao: { select: { itens: { select: { id: true } } } },
      rodadas: { orderBy: { numero: 'desc' }, take: 1, include: { respostas: true } },
    },
  });
  const anterior = checklist.rodadas[0];
  if (anterior && !anterior.concluidaEm) {
    throw new ConflictException('Este checklist já tem uma rodada aberta aguardando preenchimento');
  }
  const valorAnterior = new Map((anterior?.respostas ?? []).map((r) => [r.itemId, r]));

  return tx.rodada.create({
    data: {
      checklistId,
      numero: (anterior?.numero ?? 0) + 1,
      setorId,
      motivo,
      respostas: {
        create: checklist.versao.itens.map((item) => ({
          itemId: item.id,
          valor: valorAnterior.get(item.id)?.valor ?? '',
          observacao: valorAnterior.get(item.id)?.observacao ?? null,
        })),
      },
    },
  });
}
