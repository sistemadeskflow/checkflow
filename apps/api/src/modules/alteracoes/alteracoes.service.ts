import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, StatusAlteracao } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { montarPastaAlteracao } from '../checklists/dominio/pasta-trabalho';
import { resolverPastaReal } from '../checklists/dominio/pasta-real';
import {
  CancelarAlteracaoDto,
  ConcluirAlteracaoDto,
  CreateAlteracaoDto,
  FiltroHistoricoDto,
  ProgressoAlteracaoDto,
} from './dto/alteracao.dto';

const PESSOA = { select: { id: true, name: true } } as const;
const ABERTAS: StatusAlteracao[] = [
  StatusAlteracao.RECEBIDA,
  StatusAlteracao.EM_EXECUCAO,
];

export const INCLUDE_ALTERACAO = {
  itens: { orderBy: { ordem: 'asc' } },
  registradaPor: PESSOA,
  responsavel: PESSOA,
  concluidaPor: PESSOA,
  checklist: {
    select: {
      id: true,
      referencia: true,
      enderecoRede: true,
      status: true,
      client: { select: { id: true, name: true } },
      versao: {
        select: {
          modelo: {
            select: {
              setorPreenchimento: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  },
  _count: { select: { imagens: true } },
} satisfies Prisma.AlteracaoOpInclude;

type AlteracaoCompleta = Prisma.AlteracaoOpGetPayload<{
  include: typeof INCLUDE_ALTERACAO;
}>;

/**
 * Alterações do cliente depois do checklist (REV1, REV2…). Correm à parte do fluxo da OP: não
 * mexem no status — a OP aprovada segue em produção enquanto o cliente manda alterações.
 * Registrar: qualquer pessoa logada (recepção, pré-impressão). Executar: quem executa no setor
 * que preenche o checklist da OP (a pré-impressão).
 */
@Injectable()
export class AlteracoesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly pendencias: PendenciasService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Quadro: recebidas e em execução + concluídas dos últimos dias, com o limite do alerta. */
  async quadro() {
    const settings = await this.prisma.appSettings.findUnique({
      where: { id: 1 },
      select: { alertaAlteracaoHoras: true, diasConcluidasAlteracao: true },
    });
    const diasConcluidas = settings?.diasConcluidasAlteracao ?? 7;
    const desde = new Date(Date.now() - diasConcluidas * 24 * 3600 * 1000);
    const alteracoes = await this.prisma.alteracaoOp.findMany({
      where: {
        OR: [
          { status: { in: ABERTAS } },
          { status: StatusAlteracao.CONCLUIDA, concluidaEm: { gte: desde } },
        ],
      },
      orderBy: [{ recebidaEm: 'asc' }, { numero: 'asc' }],
      include: INCLUDE_ALTERACAO,
    });
    return {
      alertaHoras: settings?.alertaAlteracaoHoras ?? 3,
      diasConcluidas,
      alteracoes,
    };
  }

  /**
   * Histórico (o que já saiu do quadro): concluídas, canceladas e substituídas, mais recentes
   * primeiro. Filtra por texto (OP, cliente, descrição, o que foi feito), período e situação.
   */
  historico(filtro: FiltroHistoricoDto) {
    const q = filtro.q?.trim();
    const de = filtro.de ? new Date(`${filtro.de}T00:00:00`) : undefined;
    const ate = filtro.ate ? new Date(`${filtro.ate}T23:59:59.999`) : undefined;
    const contem = (campo: string) => ({
      [campo]: { contains: q, mode: 'insensitive' as const },
    });
    return this.prisma.alteracaoOp.findMany({
      where: {
        status: filtro.status
          ? filtro.status
          : {
              in: [
                StatusAlteracao.CONCLUIDA,
                StatusAlteracao.CANCELADA,
                StatusAlteracao.SUBSTITUIDA,
              ],
            },
        ...(de || ate
          ? {
              recebidaEm: {
                ...(de ? { gte: de } : {}),
                ...(ate ? { lte: ate } : {}),
              },
            }
          : {}),
        ...(q
          ? {
              OR: [
                { checklist: contem('referencia') },
                { checklist: { client: contem('name') } },
                contem('observacao'),
                contem('resultado'),
                { itens: { some: contem('descricao') } },
              ],
            }
          : {}),
      },
      orderBy: [{ recebidaEm: 'desc' }, { numero: 'desc' }],
      take: 200,
      include: INCLUDE_ALTERACAO,
    });
  }

  /** Revisões da OP (tela da OP e painel da recepção). */
  async daOp(checklistId: string) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id: checklistId },
      select: { id: true },
    });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    return this.prisma.alteracaoOp.findMany({
      where: { checklistId },
      orderBy: { numero: 'asc' },
      include: INCLUDE_ALTERACAO,
    });
  }

  async detalhe(id: string) {
    const alteracao = await this.prisma.alteracaoOp.findUnique({
      where: { id },
      include: INCLUDE_ALTERACAO,
    });
    if (!alteracao) throw new NotFoundException('Alteração não encontrada');
    return alteracao;
  }

  async registrar(dto: CreateAlteracaoDto, user: AuthenticatedUser) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id: dto.checklistId },
      select: {
        id: true,
        referencia: true,
        enderecoRede: true,
        status: true,
        client: { select: { name: true } },
        versao: {
          select: { modelo: { select: { setorPreenchimentoId: true } } },
        },
      },
    });
    if (!checklist) throw new NotFoundException('OP não encontrada');
    if (checklist.status === 'CANCELADO')
      throw new BadRequestException(
        `OP ${checklist.referencia} está cancelada`,
      );
    const recebidaEm = dto.recebidaEm ? new Date(dto.recebidaEm) : new Date();
    if (recebidaEm.getTime() > Date.now() + 5 * 60 * 1000)
      throw new BadRequestException('Data de recebimento no futuro');

    // pasta da revisão em branco: monta com Configurações › Geral (ou pasta da OP + \REVn)
    const config = dto.enderecoRede?.trim()
      ? null
      : await this.prisma.appSettings.findUnique({
          where: { id: 1 },
          select: { pastaAlteracoes: true },
        });

    let criada: AlteracaoCompleta | undefined;
    // nº da REV: o próximo da OP; duas pessoas registrando ao mesmo tempo → a unique barra e tenta de novo
    for (let tentativa = 0; tentativa < 3 && !criada; tentativa++) {
      try {
        criada = await this.prisma.$transaction(async (tx) => {
          const ultima = await tx.alteracaoOp.findFirst({
            where: { checklistId: checklist.id },
            orderBy: { numero: 'desc' },
            select: { numero: true },
          });
          const numero = (ultima?.numero ?? 0) + 1;
          if (dto.substituiAnteriores) {
            await tx.alteracaoOp.updateMany({
              where: {
                checklistId: checklist.id,
                status: StatusAlteracao.RECEBIDA,
              },
              data: {
                status: StatusAlteracao.SUBSTITUIDA,
                motivoEncerramento: `Substituída pela REV${numero}`,
              },
            });
          }
          return tx.alteracaoOp.create({
            data: {
              checklistId: checklist.id,
              numero,
              recebidaEm,
              canal: dto.canal,
              enderecoRede:
                dto.enderecoRede?.trim() ||
                montarPastaAlteracao(
                  config?.pastaAlteracoes,
                  checklist.referencia,
                  numero,
                  checklist.enderecoRede,
                ),
              observacao: dto.observacao?.trim() || null,
              registradaPorId: user.id,
              itens: {
                create: (dto.itens ?? []).map((i, ordem) => ({
                  ordem,
                  paginas: i.paginas?.trim() ?? '',
                  descricao: i.descricao.trim(),
                })),
              },
            },
            include: INCLUDE_ALTERACAO,
          });
        });
      } catch (err) {
        if (!(
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ))
          throw err;
      }
    }
    if (!criada)
      throw new ConflictException(
        'Outra alteração desta OP acabou de ser registrada — tente de novo',
      );

    // acerta o caminho com as pastas reais (Jobs\P26657\... → Jobs\P26657_CATALOGO INPOL\...)
    if (criada.enderecoRede) {
      const real = await resolverPastaReal(criada.enderecoRede);
      if (real !== criada.enderecoRede) {
        await this.prisma.alteracaoOp.update({
          where: { id: criada.id },
          data: { enderecoRede: real },
        });
        criada = { ...criada, enderecoRede: real };
      }
    }

    await this.pendencias.despachar(
      [
        {
          setorId: checklist.versao.modelo.setorPreenchimentoId,
          checklistId: checklist.id,
          tipo: 'ALTERACAO_RECEBIDA',
          mensagem: `OP ${checklist.referencia} (${checklist.client.name}): alteração REV${criada.numero} recebida${criada.observacao ? ` — ${criada.observacao.slice(0, 80)}` : ''}`,
        },
      ],
      user.id,
    );
    await this.auditar(user, 'ALTERACAO_REGISTRADA', criada, {
      itens: criada.itens.length,
      substituiAnteriores: !!dto.substituiAnteriores,
    });
    return criada;
  }

  async assumir(id: string, user: AuthenticatedUser) {
    const alteracao = await this.detalhe(id);
    await this.exigirExecutor(alteracao, user);
    const { count } = await this.prisma.alteracaoOp.updateMany({
      where: { id, status: StatusAlteracao.RECEBIDA },
      data: {
        status: StatusAlteracao.EM_EXECUCAO,
        responsavelId: user.id,
        assumidaEm: new Date(),
      },
    });
    if (count === 0)
      throw new ConflictException(this.indisponivel(await this.detalhe(id)));
    const atual = await this.detalhe(id);
    await this.auditar(user, 'ALTERACAO_ASSUMIDA', atual);
    return atual;
  }

  /** Devolve ao quadro (quem assumiu, Admin ou Gestor). Mantém o que já foi marcado nos itens. */
  async liberar(id: string, user: AuthenticatedUser) {
    const alteracao = await this.detalhe(id);
    this.exigirResponsavel(alteracao, user);
    const { count } = await this.prisma.alteracaoOp.updateMany({
      where: {
        id,
        status: StatusAlteracao.EM_EXECUCAO,
        responsavelId: alteracao.responsavelId,
      },
      data: {
        status: StatusAlteracao.RECEBIDA,
        responsavelId: null,
        assumidaEm: null,
      },
    });
    if (count === 0)
      throw new ConflictException('Esta alteração mudou — recarregue a tela');
    const atual = await this.detalhe(id);
    await this.auditar(user, 'ALTERACAO_DEVOLVIDA', atual);
    return atual;
  }

  async progresso(
    id: string,
    dto: ProgressoAlteracaoDto,
    user: AuthenticatedUser,
  ) {
    const alteracao = await this.detalhe(id);
    this.exigirResponsavel(alteracao, user);
    await this.prisma.$transaction((tx) =>
      this.gravarItens(tx, alteracao, dto),
    );
    this.realtime.emitChecklistAtualizado(alteracao.checklistId);
    return this.detalhe(id);
  }

  /**
   * Conclui descrevendo o que foi feito. Item não feito precisa de nota (por quê). As REVs da OP
   * são executadas em ordem: não conclui a REV2 com a REV1 ainda aberta.
   */
  async concluir(
    id: string,
    dto: ConcluirAlteracaoDto,
    user: AuthenticatedUser,
  ) {
    const alteracao = await this.detalhe(id);
    this.exigirResponsavel(alteracao, user);
    const anterior = await this.prisma.alteracaoOp.findFirst({
      where: {
        checklistId: alteracao.checklistId,
        numero: { lt: alteracao.numero },
        status: { in: ABERTAS },
      },
      orderBy: { numero: 'asc' },
      select: { numero: true },
    });
    if (anterior)
      throw new BadRequestException(
        `Conclua a REV${anterior.numero} desta OP antes da REV${alteracao.numero}`,
      );

    await this.prisma.$transaction(async (tx) => {
      const itens = await this.gravarItens(tx, alteracao, dto);
      const semNota = itens.filter((i) => !i.feito && !i.nota?.trim());
      if (semNota.length) {
        throw new BadRequestException(
          `Marque como feito ou explique na nota: ${semNota.map((i) => (i.paginas ? `pág. ${i.paginas}` : i.descricao)).join(', ')}`,
        );
      }
      const { count } = await tx.alteracaoOp.updateMany({
        where: { id, status: StatusAlteracao.EM_EXECUCAO },
        data: {
          status: StatusAlteracao.CONCLUIDA,
          concluidaPorId: user.id,
          concluidaEm: new Date(),
          resultado: dto.resultado.trim(),
        },
      });
      if (count === 0)
        throw new ConflictException('Esta alteração mudou — recarregue a tela');
    });
    // arte nova pronta: o card do arquivo volta para a conferência até o cliente aprovar a REV
    await this.pendencias.revisaoParaAprovacao(
      alteracao.checklistId,
      alteracao.numero,
      user,
    );
    const atual = await this.detalhe(id);
    await this.auditar(user, 'ALTERACAO_CONCLUIDA', atual, {
      resultado: atual.resultado,
    });
    return atual;
  }

  /** Cancela (cliente desistiu, registrada errada): quem registrou, executor da pré, Admin ou Gestor. */
  async cancelar(
    id: string,
    dto: CancelarAlteracaoDto,
    user: AuthenticatedUser,
  ) {
    const alteracao = await this.detalhe(id);
    if (alteracao.registradaPorId !== user.id)
      await this.exigirExecutor(alteracao, user);
    const { count } = await this.prisma.alteracaoOp.updateMany({
      where: { id, status: { in: ABERTAS } },
      data: {
        status: StatusAlteracao.CANCELADA,
        motivoEncerramento: dto.motivo.trim(),
      },
    });
    if (count === 0)
      throw new ConflictException('Só alteração em aberto pode ser cancelada');
    const atual = await this.detalhe(id);
    await this.auditar(user, 'ALTERACAO_CANCELADA', atual, {
      motivo: dto.motivo.trim(),
    });
    return atual;
  }

  private async gravarItens(
    tx: Prisma.TransactionClient,
    alteracao: AlteracaoCompleta,
    dto: ProgressoAlteracaoDto,
  ) {
    const ids = new Set(alteracao.itens.map((i) => i.id));
    if (dto.itens.some((i) => !ids.has(i.id)))
      throw new BadRequestException('Item que não pertence a esta alteração');
    for (const item of dto.itens) {
      await tx.itemAlteracao.update({
        where: { id: item.id },
        data: { feito: item.feito, nota: item.nota?.trim() || null },
      });
    }
    return tx.itemAlteracao.findMany({
      where: { alteracaoId: alteracao.id },
      orderBy: { ordem: 'asc' },
    });
  }

  private async exigirExecutor(
    alteracao: AlteracaoCompleta,
    user: AuthenticatedUser,
  ) {
    const setor = alteracao.checklist.versao.modelo.setorPreenchimento;
    if ((await this.acessos.nivel(user, setor.id)) !== 'EXECUTAR') {
      throw new ForbiddenException(
        `Só quem executa em ${setor.name} faz esta alteração`,
      );
    }
  }

  private exigirResponsavel(
    alteracao: AlteracaoCompleta,
    user: AuthenticatedUser,
  ) {
    if (alteracao.status !== StatusAlteracao.EM_EXECUCAO)
      throw new BadRequestException(this.indisponivel(alteracao));
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    if (alteracao.responsavelId !== user.id && !gestao) {
      throw new ConflictException(
        `Esta alteração está com ${alteracao.responsavel?.name ?? 'outra pessoa'}`,
      );
    }
  }

  private indisponivel(a: AlteracaoCompleta) {
    switch (a.status) {
      case StatusAlteracao.EM_EXECUCAO:
        return `REV${a.numero} já está com ${a.responsavel?.name ?? 'outra pessoa'}`;
      case StatusAlteracao.RECEBIDA:
        return `REV${a.numero} ainda não foi assumida`;
      case StatusAlteracao.CONCLUIDA:
        return `REV${a.numero} já foi concluída`;
      default:
        return `REV${a.numero} foi ${a.status === StatusAlteracao.CANCELADA ? 'cancelada' : 'substituída'}`;
    }
  }

  private async auditar(
    user: AuthenticatedUser,
    action: string,
    a: AlteracaoCompleta,
    extra: Record<string, unknown> = {},
  ) {
    await this.auditLog.log({
      actor: user,
      action,
      entityType: 'Checklist',
      entityId: a.checklistId,
      entitySnapshot: {
        code: a.checklist.referencia,
        name: `REV${a.numero}`,
        ...extra,
      },
    });
    this.realtime.emitChecklistAtualizado(a.checklistId);
  }
}
