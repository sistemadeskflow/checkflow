import { Injectable, NotFoundException } from '@nestjs/common';
import { MasterDataCategory, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateMasterDataItemDto } from './dto/create-master-data-item.dto';
import { UpdateMasterDataItemDto } from './dto/update-master-data-item.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@Injectable()
export class MasterDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll(category?: MasterDataCategory, search?: string) {
    // Cores seguem ordem de criação (não por uso/alfabética) — o usuário monta a lista
    // na ordem que faz sentido pra ele, e não quer que ela reordene sozinha.
    const orderBy: Prisma.MasterDataItemOrderByWithRelationInput[] =
      category === MasterDataCategory.COR ? [{ createdAt: 'asc' }] : [{ usageCount: 'desc' }, { name: 'asc' }];

    return this.prisma.masterDataItem.findMany({
      where: {
        category,
        name: search ? { contains: search, mode: 'insensitive' } : undefined,
      },
      orderBy,
    });
  }

  async findOrCreate(dto: CreateMasterDataItemDto) {
    const existing = await this.prisma.masterDataItem.findUnique({
      where: { category_name: { category: dto.category, name: dto.name.trim() } },
    });
    if (existing) {
      return this.prisma.masterDataItem.update({
        where: { id: existing.id },
        data: { usageCount: { increment: 1 } },
      });
    }
    return this.prisma.masterDataItem.create({ data: { ...dto, name: dto.name.trim(), usageCount: 1 } });
  }

  async update(id: string, dto: UpdateMasterDataItemDto) {
    const existing = await this.prisma.masterDataItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Item não encontrado');
    return this.prisma.masterDataItem.update({ where: { id }, data: dto });
  }

  async remove(id: string, currentUser: AuthenticatedUser) {
    const item = await this.prisma.masterDataItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Item não encontrado');

    await this.prisma.masterDataItem.delete({ where: { id } });
    await this.auditLog.log({
      actor: currentUser,
      action: 'MASTER_DATA_ITEM_DELETED',
      entityType: 'MasterDataItem',
      entityId: id,
      entitySnapshot: { category: item.category, name: item.name },
    });
    return { success: true };
  }
}
