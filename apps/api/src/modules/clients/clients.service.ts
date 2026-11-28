import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { CreateClientContactDto } from './dto/create-client-contact.dto';
import { UpdateClientContactDto } from './dto/update-client-contact.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const CONTACTS_INCLUDE = { contacts: { orderBy: [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }] } };

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll(params: { search?: string; activeOnly?: boolean } = {}) {
    return this.prisma.client.findMany({
      where: {
        ...(params.activeOnly ? { active: true } : {}),
        ...(params.search ? { name: { contains: params.search, mode: 'insensitive' } } : {}),
      },
      orderBy: { name: 'asc' },
      include: CONTACTS_INCLUDE,
    });
  }

  async findOne(id: string) {
    const client = await this.prisma.client.findUnique({ where: { id }, include: CONTACTS_INCLUDE });
    if (!client) throw new NotFoundException('Cliente não encontrado');
    return client;
  }

  create(dto: CreateClientDto) {
    return this.prisma.client.create({ data: dto, include: CONTACTS_INCLUDE });
  }

  async update(id: string, dto: UpdateClientDto) {
    await this.findOne(id);
    return this.prisma.client.update({ where: { id }, data: dto, include: CONTACTS_INCLUDE });
  }

  /** Não apaga de verdade (trabalhos antigos continuam referenciando o cliente) — só marca inativo. */
  async deactivate(id: string, currentUser: AuthenticatedUser) {
    const before = await this.findOne(id);
    const client = await this.prisma.client.update({ where: { id }, data: { active: false }, include: CONTACTS_INCLUDE });
    await this.auditLog.log({
      actor: currentUser,
      action: 'CLIENT_DEACTIVATED',
      entityType: 'Client',
      entityId: id,
      entitySnapshot: { name: before.name },
    });
    return client;
  }

  async reactivate(id: string, currentUser: AuthenticatedUser) {
    const before = await this.findOne(id);
    const client = await this.prisma.client.update({ where: { id }, data: { active: true }, include: CONTACTS_INCLUDE });
    await this.auditLog.log({
      actor: currentUser,
      action: 'CLIENT_REACTIVATED',
      entityType: 'Client',
      entityId: id,
      entitySnapshot: { name: before.name },
    });
    return client;
  }

  /** Uma empresa-cliente pode ter várias pessoas de contato cuidando de materiais diferentes
   * (ex.: financeiro, aprovação de arte) — por isso contato é uma lista, não campos soltos. */
  async addContact(clientId: string, dto: CreateClientContactDto) {
    await this.findOne(clientId);
    if (dto.isPrimary) {
      await this.prisma.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
    }
    return this.prisma.clientContact.create({ data: { ...dto, clientId } });
  }

  private async findContact(clientId: string, contactId: string) {
    const contact = await this.prisma.clientContact.findUnique({ where: { id: contactId } });
    if (!contact || contact.clientId !== clientId) throw new NotFoundException('Contato não encontrado');
    return contact;
  }

  async updateContact(clientId: string, contactId: string, dto: UpdateClientContactDto) {
    await this.findContact(clientId, contactId);
    if (dto.isPrimary) {
      await this.prisma.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
    }
    return this.prisma.clientContact.update({ where: { id: contactId }, data: dto });
  }

  async removeContact(clientId: string, contactId: string, currentUser: AuthenticatedUser) {
    const contact = await this.findContact(clientId, contactId);
    await this.prisma.clientContact.delete({ where: { id: contactId } });
    await this.auditLog.log({
      actor: currentUser,
      action: 'CLIENT_CONTACT_DELETED',
      entityType: 'ClientContact',
      entityId: contactId,
      entitySnapshot: { clientId, name: contact.name, email: contact.email, phone: contact.phone },
    });
    return { success: true };
  }
}
