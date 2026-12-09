import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isUniqueViolation } from '../../core/prisma/prisma-errors';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreateModeloDto, ModeloItemDto, UpdateModeloDto } from './dto/modelo.dto';

const INCLUDE_SETORES = {
  setorPreenchimento: { select: { id: true, name: true } },
  setorPendencia: { select: { id: true, name: true } },
  setorArquivo: { select: { id: true, name: true } },
  setorEstrutura: { select: { id: true, name: true } },
} as const;

@Injectable()
export class ModelosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Lista com a versão atual (a de maior número) e seus itens. */
  async findAll(apenasAtivos = false) {
    const modelos = await this.prisma.modelo.findMany({
      where: apenasAtivos ? { ativo: true } : undefined,
      orderBy: { nome: 'asc' },
      include: {
        ...INCLUDE_SETORES,
        versoes: { orderBy: { numero: 'desc' }, take: 1, include: { itens: { orderBy: { ordem: 'asc' } } } },
      },
    });
    const usos = await this.prisma.checklist.groupBy({ by: ['versaoId'], _count: true });
    const porVersao = new Map(usos.map((u) => [u.versaoId, u._count]));
    const totais = await this.prisma.modeloVersao.findMany({ select: { id: true, modeloId: true } });
    const totalOps = (modeloId: string) => totais.filter((v) => v.modeloId === modeloId).reduce((s, v) => s + (porVersao.get(v.id) ?? 0), 0);
    return modelos.map(({ versoes, ...m }) => ({ ...m, versaoAtual: versoes[0], totalOps: totalOps(m.id) }));
  }

  async findOne(id: string) {
    const modelo = await this.prisma.modelo.findUnique({
      where: { id },
      include: {
        ...INCLUDE_SETORES,
        versoes: { orderBy: { numero: 'desc' }, take: 1, include: { itens: { orderBy: { ordem: 'asc' } } } },
      },
    });
    if (!modelo) throw new NotFoundException('Modelo não encontrado');
    const { versoes, ...m } = modelo;
    return { ...m, versaoAtual: versoes[0] };
  }

  async create(dto: CreateModeloDto, actor: AuthenticatedUser) {
    try {
      const modelo = await this.prisma.modelo.create({
        data: {
          nome: dto.nome.trim(),
          descricao: dto.descricao,
          setorPreenchimentoId: dto.setorPreenchimentoId,
          setorPendenciaId: dto.setorPendenciaId,
          setorArquivoId: dto.setorArquivoId || null,
          setorEstruturaId: dto.setorEstruturaId || null,
          versoes: { create: { numero: 1, itens: { create: ModelosService.dadosItens(dto.itens) } } },
        },
      });
      await this.auditLog.log({ actor, action: 'MODELO_CREATED', entityType: 'Modelo', entityId: modelo.id, entitySnapshot: { name: modelo.nome } });
      return this.findOne(modelo.id);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Já existe um modelo com esse nome');
      throw err;
    }
  }

  /**
   * Cabeçalho é sempre alterado no lugar. Itens: se a versão atual ainda não foi usada por
   * nenhum checklist, são substituídos nela; se já foi usada, nasce a versão seguinte — os
   * checklists existentes continuam apontando (e exibindo) exatamente o que foi preenchido.
   */
  async update(id: string, dto: UpdateModeloDto, actor: AuthenticatedUser) {
    const atual = await this.findOne(id);
    const { itens, ...cabecalho } = dto;

    let novaVersao = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.modelo.update({ where: { id }, data: { ...cabecalho, nome: cabecalho.nome?.trim() } });
        if (!itens) return;
        const usada = (await tx.checklist.count({ where: { versaoId: atual.versaoAtual.id } })) > 0;
        if (usada) {
          novaVersao = true;
          await tx.modeloVersao.create({
            data: { modeloId: id, numero: atual.versaoAtual.numero + 1, itens: { create: ModelosService.dadosItens(itens) } },
          });
        } else {
          await tx.modeloItem.deleteMany({ where: { versaoId: atual.versaoAtual.id } });
          await tx.modeloItem.createMany({
            data: ModelosService.dadosItens(itens).map((i) => ({ ...i, versaoId: atual.versaoAtual.id })),
          });
        }
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Já existe um modelo com esse nome');
      throw err;
    }

    await this.auditLog.log({
      actor,
      action: 'MODELO_UPDATED',
      entityType: 'Modelo',
      entityId: id,
      entitySnapshot: { name: dto.nome ?? atual.nome, novaVersao },
    });
    return this.findOne(id);
  }

  /**
   * Exclui o checklist. Se já houver OPs feitas com ele, só exclui com `comOps` (o Admin
   * confirmou na tela): as OPs são apagadas junto, com o histórico — fica só a auditoria.
   */
  async remove(id: string, actor: AuthenticatedUser, comOps = false) {
    const modelo = await this.findOne(id);
    const ops = await this.prisma.checklist.findMany({ where: { versao: { modeloId: id } }, select: { id: true, referencia: true } });
    if (ops.length && !comOps) {
      throw new ConflictException(`"${modelo.nome}" tem ${ops.length} OP(s) registradas — confirme para excluir junto com elas, ou desative o checklist`);
    }
    await this.prisma.$transaction([
      this.prisma.checklist.deleteMany({ where: { id: { in: ops.map((o) => o.id) } } }),
      this.prisma.modelo.delete({ where: { id } }),
    ]);
    await this.auditLog.log({
      actor,
      action: 'MODELO_DELETED',
      entityType: 'Modelo',
      entityId: id,
      entitySnapshot: { name: modelo.nome, note: ops.length ? `com ${ops.length} OP(s): ${ops.map((o) => o.referencia).join(', ')}` : undefined },
    });
    return { success: true, opsExcluidas: ops.length };
  }

  /** Itens com rótulo vazio são ignorados (igual ao editor do Deskflow). */
  private static dadosItens(itens: ModeloItemDto[]): Prisma.ModeloItemCreateWithoutVersaoInput[] {
    return itens
      .filter((item) => item.rotulo.trim())
      .map((item, idx) => ({
        secao: item.secao?.trim() || null,
        icone: item.icone?.trim() || null,
        rotulo: item.rotulo.trim(),
        tipo: item.tipo,
        ordem: item.ordem ?? idx,
      }));
  }
}
