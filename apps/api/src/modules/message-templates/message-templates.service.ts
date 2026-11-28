import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateMessageTemplateDto } from './dto/create-message-template.dto';
import { UpdateMessageTemplateDto } from './dto/update-message-template.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@Injectable()
export class MessageTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll() {
    return this.prisma.messageTemplate.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async findOne(id: string) {
    const template = await this.prisma.messageTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Modelo de mensagem não encontrado');
    return template;
  }

  /** Só um modelo por gatilho — ao marcar um novo, o que tinha esse gatilho antes perde. */
  private async clearOtherHoldersOfTrigger(trigger: string, exceptId?: string) {
    await this.prisma.messageTemplate.updateMany({
      where: { trigger: trigger as never, id: exceptId ? { not: exceptId } : undefined },
      data: { trigger: null },
    });
  }

  async create(dto: CreateMessageTemplateDto) {
    if (dto.trigger) await this.clearOtherHoldersOfTrigger(dto.trigger);
    return this.prisma.messageTemplate.create({ data: dto });
  }

  async update(id: string, dto: UpdateMessageTemplateDto) {
    await this.findOne(id);
    if (dto.trigger) await this.clearOtherHoldersOfTrigger(dto.trigger, id);
    return this.prisma.messageTemplate.update({ where: { id }, data: dto });
  }

  async remove(id: string, currentUser: AuthenticatedUser) {
    const template = await this.findOne(id);
    await this.prisma.messageTemplate.delete({ where: { id } });
    await this.auditLog.log({
      actor: currentUser,
      action: 'MESSAGE_TEMPLATE_DELETED',
      entityType: 'MessageTemplate',
      entityId: id,
      entitySnapshot: { name: template.name },
    });
    return { success: true };
  }
}
