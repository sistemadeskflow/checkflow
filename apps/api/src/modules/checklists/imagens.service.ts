import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { NovaImagemDto } from './dto/imagem.dto';

export const TAMANHO_MAXIMO_IMAGEM = 8 * 1024 * 1024;

/** Assinatura dos formatos aceitos — o tipo vem dos bytes, não do que o navegador declarou. */
function detectarMime(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length > 6 && b.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  return null;
}

const SEM_DADOS = {
  id: true,
  elemento: true,
  legenda: true,
  mime: true,
  tamanho: true,
  criadaEm: true,
  enviadaPor: { select: { id: true, name: true } },
  alteracao: { select: { id: true, numero: true } },
  aprovacaoId: true,
} as const;

/**
 * Prints colados na OP (ex.: tela do verniz localizado, do hot stamping). Qualquer pessoa logada
 * que vê a OP pode anexar — PCP e Comercial também colam prints; quem enviou, Admin ou Gestor
 * removem.
 */
@Injectable()
export class ImagensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Todas as da OP; com `alteracaoId`, só as daquela alteração. */
  async listar(checklistId: string, alteracaoId?: string) {
    await this.garantirChecklist(checklistId);
    return this.prisma.imagemChecklist.findMany({ where: { checklistId, ...(alteracaoId ? { alteracaoId } : { aprovacaoId: null }) }, select: SEM_DADOS, orderBy: { criadaEm: 'asc' } });
  }

  async arquivo(checklistId: string, imagemId: string) {
    const imagem = await this.prisma.imagemChecklist.findFirst({ where: { id: imagemId, checklistId }, select: { mime: true, dados: true } });
    if (!imagem) throw new NotFoundException('Imagem não encontrada');
    return imagem;
  }

  async adicionar(checklistId: string, dto: NovaImagemDto, user: AuthenticatedUser) {
    const checklist = await this.garantirChecklist(checklistId);
    const dados = Buffer.from(dto.base64.replace(/^data:[^,]*,/, ''), 'base64');
    if (!dados.length) throw new BadRequestException('Imagem vazia');
    if (dados.length > TAMANHO_MAXIMO_IMAGEM) throw new BadRequestException('Imagem maior que 8 MB');
    const mime = detectarMime(dados);
    if (!mime) throw new BadRequestException('Formato não suportado — use PNG, JPG, WebP ou GIF');
    if (dto.alteracaoId) {
      const alteracao = await this.prisma.alteracaoOp.findFirst({ where: { id: dto.alteracaoId, checklistId }, select: { id: true } });
      if (!alteracao) throw new BadRequestException('Alteração não pertence a esta OP');
    }
    if (dto.aprovacaoId) {
      const aprovacao = await this.prisma.aprovacaoCliente.findFirst({ where: { id: dto.aprovacaoId, checklistId }, select: { id: true } });
      if (!aprovacao) throw new BadRequestException('Aprovação não pertence a esta OP');
    }

    const imagem = await this.prisma.imagemChecklist.create({
      data: {
        checklistId,
        elemento: dto.elemento?.trim() || null,
        legenda: dto.legenda?.trim() ?? '',
        mime,
        tamanho: dados.length,
        dados,
        alteracaoId: dto.alteracaoId ?? null,
        aprovacaoId: dto.aprovacaoId ?? null,
        enviadaPorId: user.id,
      },
      select: SEM_DADOS,
    });
    await this.auditLog.log({
      actor: user,
      action: 'IMAGEM_ADICIONADA',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: { code: checklist.referencia, legenda: imagem.legenda, elemento: imagem.elemento },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return imagem;
  }

  async remover(checklistId: string, imagemId: string, user: AuthenticatedUser) {
    const imagem = await this.prisma.imagemChecklist.findFirst({
      where: { id: imagemId, checklistId },
      select: { enviadaPorId: true, legenda: true, elemento: true, checklist: { select: { referencia: true } } },
    });
    if (!imagem) throw new NotFoundException('Imagem não encontrada');
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    if (imagem.enviadaPorId !== user.id && !gestao) throw new ForbiddenException('Só quem enviou a imagem (ou Admin/Gestor) pode removê-la');

    await this.prisma.imagemChecklist.delete({ where: { id: imagemId } });
    await this.auditLog.log({
      actor: user,
      action: 'IMAGEM_REMOVIDA',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: { code: imagem.checklist.referencia, legenda: imagem.legenda, elemento: imagem.elemento },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { success: true };
  }

  private async garantirChecklist(id: string) {
    const checklist = await this.prisma.checklist.findUnique({ where: { id }, select: { referencia: true } });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    return checklist;
  }
}
