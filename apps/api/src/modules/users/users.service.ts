import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SAFE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  jobTitle: true,
  active: true,
  createdAt: true,
  sectorId: true,
  sector: { select: { id: true, name: true } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  findAll() {
    return this.prisma.user.findMany({ select: SAFE_SELECT, orderBy: { name: 'asc' } });
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: SAFE_SELECT });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  async create(dto: CreateUserDto, currentUser: AuthenticatedUser) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Já existe um usuário com esse e-mail');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        role: dto.role,
        jobTitle: dto.jobTitle,
        sectorId: dto.sectorId ?? null,
        passwordHash,
      },
      select: SAFE_SELECT,
    });

    await this.auditLog.log({
      actor: currentUser,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      entitySnapshot: { name: user.name, email: user.email, role: user.role },
    });

    return user;
  }

  async update(id: string, dto: UpdateUserDto, currentUser: AuthenticatedUser) {
    await this.findOne(id);
    const user = await this.prisma.user.update({ where: { id }, data: dto, select: SAFE_SELECT });

    await this.auditLog.log({
      actor: currentUser,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: user.id,
      entitySnapshot: { changes: dto },
    });

    return user;
  }

  async deactivate(id: string, currentUser: AuthenticatedUser) {
    const before = await this.findOne(id);
    const user = await this.prisma.user.update({
      where: { id },
      data: { active: false },
      select: SAFE_SELECT,
    });

    await this.auditLog.log({
      actor: currentUser,
      action: 'USER_DEACTIVATED',
      entityType: 'User',
      entityId: user.id,
      entitySnapshot: { name: before.name, email: before.email },
    });

    return user;
  }

  async reactivate(id: string, currentUser: AuthenticatedUser) {
    const before = await this.findOne(id);
    const user = await this.prisma.user.update({
      where: { id },
      data: { active: true },
      select: SAFE_SELECT,
    });

    await this.auditLog.log({
      actor: currentUser,
      action: 'USER_REACTIVATED',
      entityType: 'User',
      entityId: user.id,
      entitySnapshot: { name: before.name, email: before.email },
    });

    return user;
  }

  /** ADMIN redefine a senha de outro usuário (ex.: esqueceu a senha) — sem precisar da senha atual. */
  async resetPassword(id: string, dto: ResetPasswordDto, currentUser: AuthenticatedUser) {
    const before = await this.findOne(id);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });

    await this.auditLog.log({
      actor: currentUser,
      action: 'USER_PASSWORD_RESET',
      entityType: 'User',
      entityId: id,
      entitySnapshot: { name: before.name, email: before.email, resetBy: 'admin' },
    });

    return { success: true };
  }

  /** O próprio usuário troca a senha — precisa confirmar a senha atual. */
  async changeOwnPassword(id: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Usuário não encontrado');

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) throw new BadRequestException('Senha atual incorreta');

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });

    await this.auditLog.log({
      actor: { id: user.id, name: user.name, email: user.email, role: user.role, sectorId: user.sectorId },
      action: 'USER_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      entitySnapshot: { name: user.name, email: user.email, resetBy: 'self' },
    });

    return { success: true };
  }
}
