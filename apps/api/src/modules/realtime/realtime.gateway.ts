import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConnectedSocket, MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../../core/prisma/prisma.service';
import { corsOrigem } from '../../common/origens-permitidas';
import type { Notification } from '@prisma/client';

interface JwtPayload {
  sub: string;
}

/** Quem está com a tela de uma OP aberta agora. */
export interface PresencaOp {
  userId: string;
  nome: string;
  setor: string | null;
  /** com o formulário do checklist aberto (pode ter coisa não salva) */
  preenchendo: boolean;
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
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, include: { sector: { select: { name: true } } } });
      if (!user || !user.active) throw new Error('usuário inválido');

      client.data.userId = user.id;
      client.data.nome = user.name;
      client.data.setor = user.sector?.name ?? null;
      await client.join([`user:${user.id}`, 'autenticados']);
    } catch {
      this.logger.warn(`Conexão WebSocket rejeitada (${client.id}): sem autenticação válida`);
      client.disconnect(true);
    }
  }

  /** A tela abriu uma OP (ou passou a preencher). Só presença: não muda nada no banco. */
  @SubscribeMessage('op:entrar')
  entrarNaOp(@ConnectedSocket() client: Socket, @MessageBody() dados: { checklistId?: unknown; preenchendo?: unknown } | undefined) {
    if (typeof dados?.checklistId !== 'string' || dados.checklistId.length > 64) return;
    // uma tela (socket) está em uma OP por vez
    client.data.op = { checklistId: dados.checklistId, preenchendo: dados.preenchendo === true };
  }

  @SubscribeMessage('op:sair')
  sairDaOp(@ConnectedSocket() client: Socket, @MessageBody() dados: { checklistId?: unknown } | undefined) {
    if (client.data.op?.checklistId === dados?.checklistId) client.data.op = undefined;
  }

  /** Pessoas com a OP aberta (a mesma pessoa em duas abas conta uma vez). */
  async quemEstaNaOp(checklistId: string): Promise<PresencaOp[]> {
    const porUsuario = new Map<string, PresencaOp>();
    for (const s of (await this.server?.in('autenticados').fetchSockets()) ?? []) {
      if (s.data.op?.checklistId !== checklistId || !s.data.userId) continue;
      porUsuario.set(s.data.userId, {
        userId: s.data.userId,
        nome: s.data.nome,
        setor: s.data.setor,
        preenchendo: !!s.data.op.preenchendo || !!porUsuario.get(s.data.userId)?.preenchendo,
      });
    }
    return [...porUsuario.values()];
  }

  /** OP apagada: quem está com ela aberta sai da tela (em vez de ficar agindo numa OP que não existe). */
  emitChecklistExcluido(checklistId: string, referencia: string, por: string) {
    this.server?.to('autenticados').emit('checklist:excluido', { checklistId, referencia, por });
  }

  /** Algum checklist (ou a pendência dele) mudou — listas e a tela do checklist recarregam. */
  emitChecklistAtualizado(checklistId: string) {
    this.server?.to('autenticados').emit('checklist:atualizado', { checklistId });
  }

  emitNotification(userId: string, notification: Notification) {
    this.server?.to(`user:${userId}`).emit('notification:new', notification);
  }
}
