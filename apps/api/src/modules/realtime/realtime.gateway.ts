import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../../core/prisma/prisma.service';
import { corsOrigem } from '../../common/origens-permitidas';
import type { Notification } from '@prisma/client';

interface JwtPayload {
  sub: string;
}

/** Extrai o cookie `access_token` de uma string de cookies bruta (o handshake não tem cookie-parser). */
function extractAccessTokenCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.split(';').map((c) => c.trim()).find((c) => c.startsWith('access_token='));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null;
}

/**
 * Canal em tempo real. Todo cliente autenticado entra na sala `user:{id}` (notificações
 * pessoais) e na sala `autenticados` (aviso de que algum checklist/pendência mudou — a tela
 * recarrega o que estiver mostrando).
 */
@WebSocketGateway({
  cors: { origin: corsOrigem, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        extractAccessTokenCookie(client.handshake.headers.cookie) ??
        (client.handshake.auth?.token as string | undefined) ??
        null;
      if (!token) throw new Error('sem token');

      const payload = this.jwtService.verify<JwtPayload>(token);
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.active) throw new Error('usuário inválido');

      client.data.userId = user.id;
      await client.join([`user:${user.id}`, 'autenticados']);
    } catch {
      this.logger.warn(`Conexão WebSocket rejeitada (${client.id}): sem autenticação válida`);
      client.disconnect(true);
    }
  }

  /** Algum checklist (ou a pendência dele) mudou — listas e a tela do checklist recarregam. */
  emitChecklistAtualizado(checklistId: string) {
    this.server?.to('autenticados').emit('checklist:atualizado', { checklistId });
  }

  emitNotification(userId: string, notification: Notification) {
    this.server?.to(`user:${userId}`).emit('notification:new', notification);
  }
}
