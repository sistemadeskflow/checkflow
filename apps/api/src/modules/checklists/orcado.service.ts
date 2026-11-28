import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { JdfInvalidoError, lerJdf, type OrcadoJdf } from './dominio/jdf';

/** Pasta onde o Metrics grava o JDF de cada OP (`M3Job{OP}.jdf`). Configurável por JDF_DIR. */
export const PASTA_JDF_PADRAO = '\\\\metrics01\\Metrics\\RunningVersion\\Server\\bin\\JDF';

/**
 * "Orçado": busca o JDF da OP no Metrics e guarda uma cópia na OP. A comparação com a ficha é
 * feita na tela, ao vivo, enquanto a arte-final edita — aqui só lê e guarda.
 */
@Injectable()
export class OrcadoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** Configurações › Geral; sem nada lá, JDF_DIR do .env; senão a pasta padrão do Metrics. */
  async pasta() {
    const settings = await this.prisma.appSettings.findUnique({ where: { id: 1 }, select: { jdfDir: true } });
    return settings?.jdfDir?.trim() || process.env.JDF_DIR || PASTA_JDF_PADRAO;
  }

  async obter(checklistId: string) {
    const checklist = await this.prisma.checklist.findUnique({ where: { id: checklistId }, select: { orcadoJdf: true, orcadoLidoEm: true } });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    return { orcado: (checklist.orcadoJdf as OrcadoJdf | null) ?? null, lidoEm: checklist.orcadoLidoEm, pasta: await this.pasta() };
  }

  async buscar(checklistId: string, user: AuthenticatedUser) {
    const checklist = await this.prisma.checklist.findUnique({ where: { id: checklistId }, select: { referencia: true } });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    const op = checklist.referencia.trim().toUpperCase();
    // o nº da OP vira nome de arquivo: nada de barras, pontos ou outros caracteres
    if (!/^[A-Z0-9_-]+$/.test(op)) throw new BadRequestException(`OP "${checklist.referencia}" tem caracteres que não formam um nome de JDF`);
    const pasta = await this.pasta();
    const arquivo = path.join(pasta, `M3Job${op}.jdf`);

    let xml: string;
    try {
      xml = await fs.readFile(arquivo, 'utf8');
    } catch (err) {
      const codigo = (err as NodeJS.ErrnoException).code;
      if (codigo === 'ENOENT') throw new NotFoundException(`JDF da OP ${op} não encontrado no Metrics (${arquivo})`);
      throw new ServiceUnavailableException(`Não foi possível acessar a pasta do Metrics (${pasta}): ${codigo ?? 'erro'}`);
    }

    let orcado: OrcadoJdf;
    try {
      orcado = lerJdf(xml);
    } catch (err) {
      if (err instanceof JdfInvalidoError) throw new BadRequestException(`${err.message}: ${arquivo}`);
      throw err;
    }
    if (orcado.op && orcado.op.toUpperCase() !== op) throw new BadRequestException(`O JDF ${arquivo} é da OP ${orcado.op}, não da ${op}`);

    const salvo = await this.prisma.checklist.update({
      where: { id: checklistId },
      data: { orcadoJdf: orcado as object, orcadoLidoEm: new Date() },
      select: { orcadoLidoEm: true },
    });
    await this.auditLog.log({
      actor: user,
      action: 'ORCADO_JDF_LIDO',
      entityType: 'Checklist',
      entityId: checklistId,
      entitySnapshot: { code: op, arquivo, geradoEm: orcado.geradoEm },
    });
    this.realtime.emitChecklistAtualizado(checklistId);
    return { orcado, lidoEm: salvo.orcadoLidoEm, pasta };
  }
}
