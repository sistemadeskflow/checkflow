import { Injectable } from '@nestjs/common';
import { NivelAcessoSetor } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  findForUser(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { checklist: { select: { id: true, numero: true, referencia: true } } },
    });
  }

  async markRead(id: string, userId: string) {
    await this.prisma.notification.updateMany({ where: { id, userId }, data: { read: true } });
    return { success: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
    return { success: true };
  }

  async notify(userId: string, checklistId: string | null, type: string, message: string) {
    const notification = await this.prisma.notification.create({ data: { userId, checklistId, type, message } });
    this.realtime.emitNotification(userId, notification);
    return notification;
  }

  /** Avisa quem age no setor: usuários ativos lotados nele ou com acesso EXECUTAR — exceto
   * quem disparou (não faz sentido notificar a si mesmo). Admin/Gestor não são notificados
   * por setor; acompanham pela caixa de entrada. */
  async notifySetor(sectorId: string, checklistId: string | null, type: string, message: string, exceto?: string) {
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        id: exceto ? { not: exceto } : undefined,
        OR: [{ sectorId }, { acessosSetor: { some: { sectorId, nivel: NivelAcessoSetor.EXECUTAR } } }],
      },
      select: { id: true },
    });
    await Promise.all(users.map((u) => this.notify(u.id, checklistId, type, message)));
  }
}
