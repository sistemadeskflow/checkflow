import { BadRequestException } from '@nestjs/common';
import { AcaoFluxo, EfeitoAcao, PartePendencia, Prisma, StatusChecklist, StatusPendencia } from '@prisma/client';
import { abrirRodada } from '../../checklists/dominio/rodadas';
import { descreverProblema, problemasEmAberto } from './problemas';
import { paraNumero } from '../../checklists/dominio/avaliacao';

export interface ContextoEfeito {
  tx: Prisma.TransactionClient;
  /** `parte` ARQUIVO não decide os itens da conferência — esses são da pendência da estrutura */
  pendencia: { id: string; checklistId: string; setorAtualId: string; parte: PartePendencia };
  acao: Pick<AcaoFluxo, 'nome' | 'setorDestinoId' | 'efeito'>;
  comentario?: string;
  dados: Record<string, string>;
}

export interface ResultadoEfeito {
  status: StatusPendencia;
  /** setor que fica com a pendência (null = encerrada, continua no setor atual) */
  setorParaId: string | null;
  statusChecklist?: StatusChecklist;
}

type Efeito = (ctx: ContextoEfeito) => Promise<ResultadoEfeito>;

function destino(ctx: ContextoEfeito): string {
  if (!ctx.acao.setorDestinoId) {
    throw new BadRequestException(`A ação "${ctx.acao.nome}" está sem setor de destino — corrija em Configurações › Fluxo`);
  }
  return ctx.acao.setorDestinoId;
}

/** Respostas da última rodada concluída (a que gerou/mantém a pendência). */
async function ultimaRodadaConcluida(ctx: ContextoEfeito) {
  const rodada = await ctx.tx.rodada.findFirst({
    where: { checklistId: ctx.pendencia.checklistId, concluidaEm: { not: null } },
    orderBy: { numero: 'desc' },
    include: { respostas: { include: { item: true } } },
  });
  if (!rodada) throw new BadRequestException('O checklist ainda não tem rodada concluída');
  return rodada;
}

async function aceitarProblemas(ctx: ContextoEfeito) {
  const rodada = await ultimaRodadaConcluida(ctx);
  const ids = problemasEmAberto(rodada.respostas).map((r) => r.id);
  await ctx.tx.resposta.updateMany({ where: { id: { in: ids } }, data: { aceito: true } });
  return rodada;
}

const resolvida: ResultadoEfeito = { status: StatusPendencia.RESOLVIDA, setorParaId: null, statusChecklist: StatusChecklist.APROVADO };

/** Uma implementação por efeito (Strategy). Quais ações existem e para onde levam é cadastro. */
export const EFEITOS: Record<EfeitoAcao, Efeito> = {
  ENCAMINHAR: async (ctx) => ({ status: StatusPendencia.ABERTA, setorParaId: destino(ctx) }),

  AGUARDAR_ARQUIVO: async (ctx) => ({ status: StatusPendencia.AGUARDANDO_ARQUIVO, setorParaId: destino(ctx) }),

  REABRIR_CHECKLIST: async (ctx) => {
    const setor = destino(ctx);
    const detalhes = [ctx.acao.nome, ctx.dados.arquivo && `arquivo: ${ctx.dados.arquivo}`, ctx.comentario].filter(Boolean);
    await abrirRodada(ctx.tx, ctx.pendencia.checklistId, setor, detalhes.join(' — '));
    return { status: StatusPendencia.EM_REVISAO, setorParaId: setor, statusChecklist: StatusChecklist.EM_PREENCHIMENTO };
  },

  /** Encaminha registrando o orçamento revisado (campos `orcamentoNumero`/`orcamentoValor`
   * da ação, se informados) — ex. Orçamento devolve ao Comercial, Comercial devolve ao PCP
   * "alterou orçamento". Quem aprova continua sendo o PCP. */
  ALTERAR_ORCAMENTO: async (ctx) => {
    const setor = destino(ctx);
    const valor = ctx.dados.orcamentoValor !== undefined ? paraNumero(ctx.dados.orcamentoValor) : undefined;
    await ctx.tx.checklist.update({
      where: { id: ctx.pendencia.checklistId },
      data: {
        orcamentoNumero: ctx.dados.orcamentoNumero || undefined,
        orcamentoValor: valor ?? undefined,
      },
    });
    return { status: StatusPendencia.ABERTA, setorParaId: setor };
  },

  ACEITAR_DIVERGENCIA: async (ctx) => {
    if (ctx.pendencia.parte !== PartePendencia.ARQUIVO) await aceitarProblemas(ctx);
    return resolvida;
  },

  RESOLVER: async (ctx) => {
    if (ctx.pendencia.parte === PartePendencia.ARQUIVO) return resolvida;
    const rodada = await ultimaRodadaConcluida(ctx);
    const abertos = problemasEmAberto(rodada.respostas);
    if (abertos.length) {
      throw new BadRequestException(`Ainda há problemas sem decisão: ${abertos.map(descreverProblema).join('; ')}`);
    }
    return resolvida;
  },

  CANCELAR: async () => ({ status: StatusPendencia.CANCELADA, setorParaId: null, statusChecklist: StatusChecklist.CANCELADO }),
};

/** Efeitos que precisam de setor de destino cadastrado na ação. */
export const EFEITOS_COM_DESTINO: EfeitoAcao[] = [
  EfeitoAcao.ENCAMINHAR,
  EfeitoAcao.AGUARDAR_ARQUIVO,
  EfeitoAcao.REABRIR_CHECKLIST,
  EfeitoAcao.ALTERAR_ORCAMENTO,
];

export const STATUS_ATIVOS: StatusPendencia[] = [StatusPendencia.ABERTA, StatusPendencia.EM_REVISAO, StatusPendencia.AGUARDANDO_ARQUIVO];
