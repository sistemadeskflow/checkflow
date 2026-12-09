import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { STATUS_ATIVOS } from './dominio/efeitos';
import { CienteRecadoDto, EnviarRecadoDto } from './dto/recado.dto';

/**
 * Recado entre setores: quem está com uma parte da OP fala com o card que está em outro setor
 * sem tirar a pendência de ninguém (ex.: o Comercial, revendo o orçamento, pede à Recepção que
 * siga com as provas). O card de destino fica destacado no quadro até alguém de lá dar "ciente".
 */
@Injectable()
export class RecadosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async enviar(
    pendenciaId: string,
    dto: EnviarRecadoDto,
    user: AuthenticatedUser,
  ) {
    const pendencia = await this.prisma.pendencia.findUnique({
      where: { id: pendenciaId },
      include: {
        checklist: { select: { id: true, referencia: true } },
        setorAtual: { select: { id: true, name: true } },
      },
    });
    if (!pendencia) throw new NotFoundException('Pendência não encontrada');
    if (!STATUS_ATIVOS.includes(pendencia.status))
      throw new BadRequestException('Esta pendência já foi encerrada');
    const meus = await this.acessos.setoresExecutaveis(user);
    if (!meus.length)
      throw new ForbiddenException(
        'Você só visualiza — não pode mandar recado',
      );
    const texto = dto.texto.trim();
    if (texto.length < 3) throw new BadRequestException('Escreva o recado');

    // de onde: o setor do usuário (se ele age lá), senão o primeiro em que age
    const setorDeId =
      user.sectorId && meus.includes(user.sectorId) ? user.sectorId : meus[0];
    const recado = await this.prisma.recadoPendencia.create({
      data: {
        checklistId: pendencia.checklistId,
        pendenciaId,
        setorDeId,
        setorParaId: pendencia.setorAtualId,
        texto,
        autorId: user.id,
        autorNome: user.name,
      },
      include: { setorDe: { select: { id: true, name: true } } },
    });
    const de = recado.setorDe?.name ?? user.name;
    await this.notifications.notifySetor(
      pendencia.setorAtualId,
      pendencia.checklistId,
      'RECADO',
      `Recado de ${de} — OP ${pendencia.checklist.referencia}: ${texto}`,
      user.id,
    );
    this.realtime.emitChecklistAtualizado(pendencia.checklistId);
    return recado;
  }

  async ciente(
    pendenciaId: string,
    recadoId: string,
    dto: CienteRecadoDto,
    user: AuthenticatedUser,
  ) {
    const recado = await this.prisma.recadoPendencia.findFirst({
      where: { id: recadoId, pendenciaId },
      include: {
        pendencia: { select: { setorAtualId: true } },
        checklist: { select: { referencia: true } },
      },
    });
    if (!recado) throw new NotFoundException('Recado não encontrado');
    if (recado.cienteEm)
      throw new BadRequestException(
        `${recado.cienteNome ?? 'Alguém'} já deu ciente neste recado`,
      );
    // quem está com o card agora (ou para quem foi mandado, se o card andou depois)
    const pode = (
      await Promise.all(
        [recado.pendencia.setorAtualId, recado.setorParaId].map((s) =>
          this.acessos.nivel(user, s),
        ),
      )
    ).includes('EXECUTAR');
    if (!pode)
      throw new ForbiddenException(
        'Só quem executa no setor do card dá ciente no recado',
      );
    const resposta = dto.resposta?.trim() || null;
    const { count } = await this.prisma.recadoPendencia.updateMany({
      where: { id: recadoId, cienteEm: null },
      data: { cienteEm: new Date(), cienteNome: user.name, resposta },
    });
    if (!count)
      throw new BadRequestException('Alguém já deu ciente neste recado');
    if (recado.autorId && recado.autorId !== user.id) {
      await this.notifications.notify(
        recado.autorId,
        recado.checklistId,
        'RECADO_CIENTE',
        `${user.name} deu ciente no seu recado — OP ${recado.checklist.referencia}${resposta ? `: ${resposta}` : ''}`,
      );
    }
    this.realtime.emitChecklistAtualizado(recado.checklistId);
    return { success: true };
  }
}
