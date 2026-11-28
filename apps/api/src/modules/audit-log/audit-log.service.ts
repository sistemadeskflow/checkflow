import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuditLog } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  /** Registra uma ação de auditoria. `entitySnapshot` guarda dados que sobrevivem mesmo se o registro for apagado depois. */
  log(params: {
    actor: AuthenticatedUser;
    action: string;
    entityType: string;
    entityId?: string;
    entitySnapshot?: Record<string, unknown>;
  }) {
    return this.prisma.auditLog.create({
      data: {
        actorId: params.actor.id,
        actorName: params.actor.name,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        entitySnapshot: params.entitySnapshot as Prisma.InputJsonValue | undefined,
      },
    });
  }

  findAll(filters: { entityType?: string; entityId?: string; actorId?: string; q?: string; skip?: number; take?: number }) {
    const skip = filters.skip ?? 0;
    const take = Math.min(filters.take ?? 50, 200);
    if (filters.q) {
      return this.prisma.$queryRaw<AuditLog[]>`
        SELECT * FROM audit_logs
        ${this.buildSearchClause(filters)}
        ORDER BY "createdAt" DESC
        LIMIT ${take} OFFSET ${skip}
      `;
    }
    return this.prisma.auditLog.findMany({
      where: this.buildWhere(filters),
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    });
  }

  async count(filters: { entityType?: string; entityId?: string; actorId?: string; q?: string }) {
    if (filters.q) {
      const rows = await this.prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*)::bigint AS count FROM audit_logs
        ${this.buildSearchClause(filters)}
      `;
      return Number(rows[0]?.count ?? 0);
    }
    return this.prisma.auditLog.count({ where: this.buildWhere(filters) });
  }

  private buildWhere(filters: { entityType?: string; entityId?: string; actorId?: string }): Prisma.AuditLogWhereInput {
    const { entityType, entityId, actorId } = filters;
    return { entityType, entityId, actorId };
  }

  /** `q` busca livre por quem fez, o quê e sobre qual registro — nome de quem agiu, o
   * código da ação (ex. "JOB_DELETED"), o tipo/id da entidade, e também dentro do
   * "retrato" salvo da entidade (`entitySnapshot`, ex. nome do cliente, código do
   * trabalho) — é o dado mais visível pro usuário na tela, então precisa ser buscável.
   * Prisma não filtra texto livre dentro de um campo Json arbitrário, por isso é `$queryRaw`
   * aqui (o resto do módulo usa Prisma normal); `entitySnapshot::text` cobre a busca por
   * qualquer valor guardado nele, casteado pra string. */
  private buildSearchClause(filters: { entityType?: string; entityId?: string; actorId?: string; q?: string }): Prisma.Sql {
    const conditions: Prisma.Sql[] = [];
    if (filters.entityType) conditions.push(Prisma.sql`"entityType" = ${filters.entityType}`);
    if (filters.entityId) conditions.push(Prisma.sql`"entityId" = ${filters.entityId}`);
    if (filters.actorId) conditions.push(Prisma.sql`"actorId" = ${filters.actorId}`);
    if (filters.q) {
      const pattern = `%${filters.q}%`;
      conditions.push(Prisma.sql`(
        "actorName" ILIKE ${pattern} OR
        action ILIKE ${pattern} OR
        "entityType" ILIKE ${pattern} OR
        "entityId" ILIKE ${pattern} OR
        "entitySnapshot"::text ILIKE ${pattern}
      )`);
    }
    return conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;
  }
}
