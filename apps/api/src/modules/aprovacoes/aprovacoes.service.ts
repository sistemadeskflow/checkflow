import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ResultadoAprovacao,
  Role,
  StatusAlteracao,
  StatusChecklist,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { nomeVersao, situacaoAprovacao } from './dominio/situacao';
import {
  DesfazerAprovacaoDto,
  RegistrarAprovacaoDto,
} from './dto/aprovacao.dto';

export const ROTULO_RESULTADO: Record<ResultadoAprovacao, string> = {
  APROVADO: 'Cliente aprovou',
  APROVADO_RESSALVA: 'Cliente aprovou com ressalva',
  REPROVADO: 'Cliente reprovou',
};

/** tolerância para relógio diferente entre o computador e o servidor */
const FUTURO_TOLERADO_MS = 5 * 60_000;

/**
 * Aprovação do cliente: o registro de quando, como e por quem os arquivos foram aprovados —
 * substitui a ficha técnica impressa assinada. Quem executa em algum setor registra; o
 * histórico nunca se apaga (engano se desfaz com motivo).
 */
@Injectable()
export class AprovacoesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly pendencias: PendenciasService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Versão atual dos arquivos: a REV mais recente que não foi cancelada (0 = original). */
  static async revisaoAtual(
    prisma: Pick<PrismaService, 'alteracaoOp'>,
    checklistId: string,
  ) {
    const rev = await prisma.alteracaoOp.findFirst({
      where: { checklistId, status: { not: StatusAlteracao.CANCELADA } },
      orderBy: { numero: 'desc' },
      select: { numero: true },
    });
    return rev?.numero ?? 0;
  }

  async listar(checklistId: string, user?: AuthenticatedUser) {
    await this.garantirChecklist(checklistId);
    const [aprovacoes, revisaoAtual, podeRegistrar] = await Promise.all([
      this.prisma.aprovacaoCliente.findMany({
        where: { checklistId },
        orderBy: { registradoEm: 'desc' },
        include: {
          registradoPor: { select: { id: true, name: true } },
          imagens: {
            select: {
              id: true,
              legenda: true,
              mime: true,
              tamanho: true,
              criadaEm: true,
            },
            orderBy: { criadaEm: 'asc' },
          },
        },
      }),
      AprovacoesService.revisaoAtual(this.prisma, checklistId),
      user ? this.podeRegistrar(user) : false,
    ]);
    const vigente = aprovacoes.find((a) => !a.desfeitaEm) ?? null;
    return {
      revisaoAtual,
      estado: situacaoAprovacao(vigente, revisaoAtual),
      vigenteId: vigente?.id ?? null,
      podeRegistrar,
      aprovacoes,
    };
  }

  /** Registra quem executa num setor marcado "registra aprovação do cliente" (Configurações ›
   * Setores — ex. Recepção e Pré-impressão), ou a gestão. */
  async podeRegistrar(user: AuthenticatedUser) {
    if (user.role === Role.ADMIN || user.role === Role.GESTOR) return true;
    const ids = await this.acessos.setoresExecutaveis(user);
    if (!ids.length) return false;
    return (
      (await this.prisma.sector.count({
        where: { id: { in: ids }, registraAprovacao: true },
      })) > 0
    );
  }

  private async exigirPodeRegistrar(user: AuthenticatedUser) {
    if (await this.podeRegistrar(user)) return;
    const setores = await this.prisma.sector.findMany({
      where: { registraAprovacao: true },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    throw new ForbiddenException(
      setores.length
        ? `Só quem executa em ${setores.map((s) => s.name).join(' ou ')} registra a aprovação do cliente`
        : 'Nenhum setor está liberado para registrar a aprovação do cliente (Configurações › Setores)',
    );
  }

  async registrar(
    checklistId: string,
    dto: RegistrarAprovacaoDto,
    user: AuthenticatedUser,
  ) {
    await this.exigirPodeRegistrar(user);
    const checklist = await this.prisma.checklist.findUnique({
      where: { id: checklistId },
      select: { id: true, referencia: true, clientId: true, status: true },
    });
    if (!checklist) throw new NotFoundException('OP não encontrada');
    if (checklist.status === StatusChecklist.CANCELADO)
      throw new BadRequestException('OP cancelada');

    const revisaoAtual = await AprovacoesService.revisaoAtual(
      this.prisma,
      checklistId,
    );
    const revisao = dto.revisao ?? revisaoAtual;
    if (revisao > revisaoAtual)
      throw new BadRequestException(
        `Esta OP ainda não tem ${nomeVersao(revisao)}`,
      );
    if (revisao > 0) {
      const rev = await this.prisma.alteracaoOp.findFirst({
        where: { checklistId, numero: revisao },
        select: { status: true },
      });
      if (!rev || rev.status === StatusAlteracao.CANCELADA)
        throw new BadRequestException(
          `${nomeVersao(revisao)} não existe ou foi cancelada`,
        );
    }

    const aprovadoEm = dto.aprovadoEm ? new Date(dto.aprovadoEm) : new Date();
    if (aprovadoEm.getTime() > Date.now() + FUTURO_TOLERADO_MS)
      throw new BadRequestException(
        'A data da aprovação não pode ser no futuro',
      );

    let aprovadorNome = dto.aprovadorNome?.trim() ?? '';
    if (dto.aprovadorContatoId) {
      const contato = await this.prisma.clientContact.findFirst({
        where: { id: dto.aprovadorContatoId, clientId: checklist.clientId },
        select: { name: true },
      });
      if (!contato)
        throw new BadRequestException('Contato não é deste cliente');
      aprovadorNome = contato.name;
    }
    if (!aprovadorNome)
      throw new BadRequestException('Informe quem aprovou no cliente');

    const observacao = dto.observacao?.trim() || null;
    if (dto.resultado !== ResultadoAprovacao.APROVADO && !observacao) {
      throw new BadRequestException(
        dto.resultado === ResultadoAprovacao.REPROVADO
          ? 'Descreva o que o cliente pediu para mudar'
          : 'Descreva a ressalva do cliente',
      );
    }

    const descricao = `${ROTULO_RESULTADO[dto.resultado]} (${nomeVersao(revisao)}) — ${aprovadorNome}`;
    const { aprovacao, encerradas } = await this.prisma.$transaction(
      async (tx) => {
        const aprovacao = await tx.aprovacaoCliente.create({
          data: {
            checklistId,
            resultado: dto.resultado,
            meio: dto.meio,
            aprovadoEm,
            aprovadorNome,
            aprovadorContatoId: dto.aprovadorContatoId ?? null,
            revisao,
            observacao,
            registradoPorId: user.id,
          },
        });
        // aprovou: a pendência do arquivo (que esperava o cliente) acaba aqui
        const encerradas =
          dto.resultado === ResultadoAprovacao.REPROVADO
            ? 0
            : await this.pendencias.encerrarArquivoPorAprovacao(
                tx,
                checklistId,
                descricao,
                user,
              );
        return { aprovacao, encerradas };
      },
    );

    await this.auditLog.log({
      actor: user,
      action: 'APROVACAO_CLIENTE',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: {
        code: checklist.referencia,
        name: descricao,
        meio: dto.meio,
        aprovadoEm: aprovadoEm.toISOString(),
        note: observacao ?? undefined,
      },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { ...aprovacao, pendenciasEncerradas: encerradas };
  }

  /** Desfaz um registro errado: some da situação, fica no histórico com o motivo. */
  async desfazer(
    checklistId: string,
    aprovacaoId: string,
    dto: DesfazerAprovacaoDto,
    user: AuthenticatedUser,
  ) {
    const aprovacao = await this.prisma.aprovacaoCliente.findFirst({
      where: { id: aprovacaoId, checklistId },
      include: { checklist: { select: { referencia: true } } },
    });
    if (!aprovacao)
      throw new NotFoundException('Registro de aprovação não encontrado');
    if (aprovacao.desfeitaEm)
      throw new BadRequestException('Este registro já foi desfeito');
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    if (aprovacao.registradoPorId !== user.id && !gestao)
      throw new ForbiddenException(
        'Só quem registrou (ou Admin/Gestor) pode desfazer',
      );

    const motivo = dto.motivo.trim();
    await this.prisma.aprovacaoCliente.update({
      where: { id: aprovacaoId },
      data: {
        desfeitaEm: new Date(),
        desfeitaPorNome: user.name,
        motivoDesfeita: motivo,
      },
    });
    await this.auditLog.log({
      actor: user,
      action: 'APROVACAO_CLIENTE_DESFEITA',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: {
        code: aprovacao.checklist.referencia,
        name: `${ROTULO_RESULTADO[aprovacao.resultado]} (${nomeVersao(aprovacao.revisao)})`,
        note: motivo,
      },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { success: true };
  }

  private async garantirChecklist(id: string) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!checklist) throw new NotFoundException('OP não encontrada');
  }
}
