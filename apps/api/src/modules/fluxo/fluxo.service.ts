import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EfeitoAcao, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { EFEITOS_COM_DESTINO } from '../pendencias/dominio/efeitos';
import { CreateAcaoFluxoDto, UpdateAcaoFluxoDto } from './dto/acao-fluxo.dto';

const INCLUDE = {
  setorOrigem: { select: { id: true, name: true } },
  setorDestino: { select: { id: true, name: true } },
} as const;

@Injectable()
export class FluxoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  listar() {
    return this.prisma.acaoFluxo.findMany({
      orderBy: [{ setorOrigem: { order: 'asc' } }, { ordem: 'asc' }, { nome: 'asc' }],
      include: INCLUDE,
    });
  }

  async criar(dto: CreateAcaoFluxoDto, actor: AuthenticatedUser) {
    FluxoService.validar(dto.efeito, dto.setorDestinoId);
    const acao = await this.prisma.acaoFluxo.create({
      data: { ...dto, setorDestinoId: FluxoService.destino(dto.efeito, dto.setorDestinoId), campos: (dto.campos ?? []) as unknown as Prisma.InputJsonValue },
      include: INCLUDE,
    });
    await this.auditLog.log({ actor, action: 'ACAO_FLUXO_CREATED', entityType: 'AcaoFluxo', entityId: acao.id, entitySnapshot: { name: acao.nome } });
    return acao;
  }

  async atualizar(id: string, dto: UpdateAcaoFluxoDto, actor: AuthenticatedUser) {
    const atual = await this.prisma.acaoFluxo.findUnique({ where: { id } });
    if (!atual) throw new NotFoundException('Ação não encontrada');
    const efeito = dto.efeito ?? atual.efeito;
    const destino = dto.setorDestinoId !== undefined ? dto.setorDestinoId : atual.setorDestinoId;
    FluxoService.validar(efeito, destino);
    const acao = await this.prisma.acaoFluxo.update({
      where: { id },
      data: {
        ...dto,
        setorDestinoId: FluxoService.destino(efeito, destino),
        campos: dto.campos ? (dto.campos as unknown as Prisma.InputJsonValue) : undefined,
      },
      include: INCLUDE,
    });
    await this.auditLog.log({ actor, action: 'ACAO_FLUXO_UPDATED', entityType: 'AcaoFluxo', entityId: id, entitySnapshot: { name: acao.nome } });
    return acao;
  }

  /** Histórico não se perde: a tramitação guarda o nome da ação (`descricao`). */
  async remover(id: string, actor: AuthenticatedUser) {
    const acao = await this.prisma.acaoFluxo.findUnique({ where: { id } });
    if (!acao) throw new NotFoundException('Ação não encontrada');
    await this.prisma.acaoFluxo.delete({ where: { id } });
    await this.auditLog.log({ actor, action: 'ACAO_FLUXO_DELETED', entityType: 'AcaoFluxo', entityId: id, entitySnapshot: { name: acao.nome } });
    return { success: true };
  }

  private static validar(efeito: EfeitoAcao, setorDestinoId?: string | null) {
    if (EFEITOS_COM_DESTINO.includes(efeito) && !setorDestinoId) {
      throw new BadRequestException('Este efeito encaminha a pendência — informe o setor de destino');
    }
  }

  /** Efeitos que encerram a pendência não usam destino — não guarda lixo. */
  private static destino(efeito: EfeitoAcao, setorDestinoId?: string | null) {
    return EFEITOS_COM_DESTINO.includes(efeito) ? setorDestinoId : null;
  }
}
