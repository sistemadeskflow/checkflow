import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, StatusChecklist } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

/** o que vai nas listas (fila, lista de OPs): quais serviços já foram feitos */
export const SERVICOS_FEITOS = {
  servicosRealizados: {
    select: { servicoId: true, feitoEm: true, feitoPorNome: true },
  },
} as const;

const gestao = (user: AuthenticatedUser) =>
  user.role === Role.ADMIN || user.role === Role.GESTOR;

/**
 * "O que realizar" da OP (prova montada, InSite…): quem executa num setor marcado em
 * Configurações › Setores ("Marca serviços realizados" — ex. Recepção e Pré-impressão) tica
 * o serviço como feito; fica gravado quando e quem. Desmarcar: quem marcou ou a gestão.
 */
@Injectable()
export class ServicosRealizadosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async podeMarcar(user: AuthenticatedUser) {
    if (gestao(user)) return true;
    const ids = await this.acessos.setoresExecutaveis(user);
    return (
      ids.length > 0 &&
      (await this.prisma.sector.count({
        where: { id: { in: ids }, marcaServicos: true },
      })) > 0
    );
  }

  async marcar(
    checklistId: string,
    servicoId: string,
    observacao: string | undefined,
    user: AuthenticatedUser,
  ) {
    if (!(await this.podeMarcar(user))) {
      const setores = await this.prisma.sector.findMany({
        where: { marcaServicos: true },
        select: { name: true },
        orderBy: { name: 'asc' },
      });
      throw new ForbiddenException(
        setores.length
          ? `Só quem executa em ${setores.map((s) => s.name).join(' ou ')} marca o serviço como realizado`
          : 'Nenhum setor está liberado para marcar serviços realizados (Configurações › Setores)',
      );
    }
    const checklist = await this.prisma.checklist.findUnique({
      where: { id: checklistId },
      select: { referencia: true, status: true, servicosIds: true },
    });
    if (!checklist) throw new NotFoundException('OP não encontrada');
    if (checklist.status === StatusChecklist.CANCELADO)
      throw new BadRequestException('OP cancelada');
    if (!checklist.servicosIds.includes(servicoId))
      throw new BadRequestException(
        'Este serviço não está no "O que realizar" da OP',
      );
    const servico = await this.prisma.masterDataItem.findUnique({
      where: { id: servicoId },
      select: { name: true },
    });
    const ja = await this.prisma.servicoRealizado.findUnique({
      where: { checklistId_servicoId: { checklistId, servicoId } },
    });
    if (ja)
      throw new BadRequestException(
        `${ja.servicoNome} já foi marcado por ${ja.feitoPorNome}`,
      );

    const feito = await this.prisma.servicoRealizado.create({
      data: {
        checklistId,
        servicoId,
        servicoNome: servico?.name ?? 'Serviço',
        feitoPorId: user.id,
        feitoPorNome: user.name,
        observacao: observacao?.trim() || null,
      },
    });
    await this.auditLog.log({
      actor: user,
      action: 'SERVICO_REALIZADO',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: {
        code: checklist.referencia,
        name: feito.servicoNome,
        note: feito.observacao ?? undefined,
      },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return feito;
  }

  async desmarcar(
    checklistId: string,
    servicoId: string,
    user: AuthenticatedUser,
  ) {
    const feito = await this.prisma.servicoRealizado.findUnique({
      where: { checklistId_servicoId: { checklistId, servicoId } },
      include: { checklist: { select: { referencia: true } } },
    });
    if (!feito)
      throw new NotFoundException(
        'Este serviço não está marcado como realizado',
      );
    if (feito.feitoPorId !== user.id && !gestao(user)) {
      throw new ForbiddenException(
        `Só ${feito.feitoPorNome} (quem marcou) ou a gestão desmarca`,
      );
    }
    await this.prisma.servicoRealizado.delete({ where: { id: feito.id } });
    await this.auditLog.log({
      actor: user,
      action: 'SERVICO_DESMARCADO',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: {
        code: feito.checklist.referencia,
        name: feito.servicoNome,
        note: `marcado por ${feito.feitoPorNome}`,
      },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { success: true };
  }
}
