import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isForeignKeyViolation } from '../../core/prisma/prisma-errors';
import { CreateSectorDto } from './dto/create-sector.dto';
import { UpdateSectorDto } from './dto/update-sector.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@Injectable()
export class SectorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll() {
    return this.prisma.sector.findMany({
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
  }

  async findOne(id: string) {
    const sector = await this.prisma.sector.findUnique({ where: { id } });
    if (!sector) throw new NotFoundException('Setor não encontrado');
    return sector;
  }

  create(dto: CreateSectorDto) {
    return this.prisma.sector.create({ data: dto });
  }

  async update(id: string, dto: UpdateSectorDto) {
    await this.findOne(id);
    return this.prisma.sector.update({ where: { id }, data: dto });
  }

  async remove(id: string, currentUser: AuthenticatedUser) {
    const sector = await this.findOne(id);
    try {
      await this.prisma.sector.delete({ where: { id } });
    } catch (err) {
      if (isForeignKeyViolation(err)) {
        throw new BadRequestException(
          `"${sector.name}" está em uso — há modelo, ação de fluxo, rodada ou pendência ligados a este setor.`,
        );
      }
      throw err;
    }
    await this.auditLog.log({
      actor: currentUser,
      action: 'SECTOR_DELETED',
      entityType: 'Sector',
      entityId: id,
      entitySnapshot: { name: sector.name },
    });
    return { success: true };
  }
}
