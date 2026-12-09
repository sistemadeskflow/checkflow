import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StatusChecklist } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { montarLinhaTempo } from './dominio/linha-tempo';

export interface OpEncontrada {
  id: string;
  referencia: string;
  cliente: string | null;
  status: StatusChecklist | 'EXCLUIDA';
  criadoEm: Date | null;
  excluidaEm: Date | null;
}

const snap = (v: Prisma.JsonValue | null) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;

const texto = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Linha do tempo da OP — derivada do que já está gravado (nada novo é registrado aqui). */
@Injectable()
export class LinhaTempoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Procura pelo nº da OP — inclusive as já excluídas, que só sobrevivem na auditoria. */
  async buscar(op: string): Promise<OpEncontrada[]> {
    const termo = op.trim();
    if (termo.length < 2) return [];
    const ops = await this.prisma.checklist.findMany({
      where: { referencia: { contains: termo, mode: 'insensitive' } },
      select: {
        id: true,
        referencia: true,
        status: true,
        criadoEm: true,
        client: { select: { name: true } },
      },
      orderBy: { criadoEm: 'desc' },
      take: 20,
    });
    const excluidas = await this.prisma.$queryRaw<
      { entityId: string; createdAt: Date; code: string; name: string | null }[]
    >`
      SELECT "entityId", "createdAt", "entitySnapshot"->>'code' AS code, "entitySnapshot"->>'name' AS name
      FROM audit_logs
      WHERE "entityType" = 'Checklist' AND action = 'CHECKLIST_DELETED'
        AND "entitySnapshot"->>'code' ILIKE ${'%' + termo.replace(/[\\%_]/g, '\\$&') + '%'}
      ORDER BY "createdAt" DESC
      LIMIT 20
    `;
    const ids = new Set(ops.map((o) => o.id));
    const criacoes = excluidas.length
      ? await this.prisma.auditLog.findMany({
          where: {
            entityType: 'Checklist',
            action: 'CHECKLIST_CREATED',
            entityId: { in: excluidas.map((e) => e.entityId) },
          },
          select: { entityId: true, createdAt: true },
        })
      : [];
    return [
      ...ops.map((o) => ({
        id: o.id,
        referencia: o.referencia,
        cliente: o.client.name,
        status: o.status,
        criadoEm: o.criadoEm,
        excluidaEm: null,
      })),
      ...excluidas
        .filter((e) => !ids.has(e.entityId))
        .map((e) => ({
          id: e.entityId,
          referencia: e.code,
          cliente: e.name,
          status: 'EXCLUIDA' as const,
          criadoEm:
            criacoes.find((c) => c.entityId === e.entityId)?.createdAt ?? null,
          excluidaEm: e.createdAt,
        })),
    ];
  }

  async montar(id: string) {
    const nome = { select: { name: true } };
    const [checklist, registros] = await Promise.all([
      this.prisma.checklist.findUnique({
        where: { id },
        select: {
          id: true,
          numero: true,
          referencia: true,
          status: true,
          criadoEm: true,
          client: { select: { name: true } },
          criadoPor: nome,
          rodadas: {
            orderBy: { numero: 'asc' },
            select: {
              numero: true,
              motivo: true,
              iniciadaEm: true,
              assumidaEm: true,
              concluidaEm: true,
              setor: nome,
              responsavel: nome,
              concluidaPor: nome,
            },
          },
          pendencias: {
            orderBy: { abertaEm: 'asc' },
            select: {
              parte: true,
              motivo: true,
              encerradaEm: true,
              tramitacoes: {
                orderBy: { criadaEm: 'asc' },
                select: {
                  criadaEm: true,
                  descricao: true,
                  autorNome: true,
                  statusPara: true,
                  comentario: true,
                  setorDe: nome,
                  setorPara: nome,
                },
              },
            },
          },
          alteracoes: {
            orderBy: { numero: 'asc' },
            select: {
              numero: true,
              recebidaEm: true,
              canal: true,
              observacao: true,
              assumidaEm: true,
              concluidaEm: true,
              resultado: true,
              status: true,
              motivoEncerramento: true,
              atualizadaEm: true,
              registradaPor: nome,
              responsavel: nome,
              concluidaPor: nome,
              _count: { select: { itens: true } },
            },
          },
          aprovacoes: {
            orderBy: { aprovadoEm: 'asc' },
            select: {
              resultado: true,
              meio: true,
              aprovadoEm: true,
              aprovadorNome: true,
              revisao: true,
              observacao: true,
              registradoEm: true,
              desfeitaEm: true,
              desfeitaPorNome: true,
              motivoDesfeita: true,
              registradoPor: nome,
            },
          },
          correcoes: {
            orderBy: { criadaEm: 'asc' },
            select: {
              criadaEm: true,
              autorNome: true,
              motivo: true,
              rodadaNumero: true,
            },
          },
          recados: {
            orderBy: { criadoEm: 'asc' },
            select: {
              criadoEm: true,
              texto: true,
              autorNome: true,
              cienteEm: true,
              cienteNome: true,
              resposta: true,
              setorDe: nome,
              setorPara: nome,
              pendencia: { select: { parte: true } },
            },
          },
        },
      }),
      this.prisma.auditLog.findMany({
        where: { entityType: 'Checklist', entityId: id },
        orderBy: { createdAt: 'asc' },
        select: {
          createdAt: true,
          action: true,
          actorName: true,
          entitySnapshot: true,
        },
      }),
    ]);
    // OP excluída: as ações das pendências ficaram na auditoria como "#nº" (gravado desde a abertura/exclusão)
    if (!checklist) {
      const numero = registros
        .map((r) => snap(r.entitySnapshot)?.numero)
        .find((n) => typeof n === 'number');
      if (numero) {
        const acoes = await this.prisma.auditLog.findMany({
          where: {
            entityType: 'Pendencia',
            entitySnapshot: { path: ['code'], equals: `#${numero}` },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            createdAt: true,
            action: true,
            actorName: true,
            entitySnapshot: true,
          },
        });
        registros.push(...acoes);
      }
    }
    if (!checklist && registros.length === 0)
      throw new NotFoundException('OP não encontrada');

    const linha = montarLinhaTempo({
      op: checklist && {
        criadoEm: checklist.criadoEm,
        criadoPor: checklist.criadoPor.name,
        encerrada:
          checklist.status === StatusChecklist.APROVADO ||
          checklist.status === StatusChecklist.CANCELADO,
      },
      rodadas: (checklist?.rodadas ?? []).map((r) => ({
        ...r,
        setor: r.setor.name,
        responsavel: r.responsavel?.name,
        concluidaPor: r.concluidaPor?.name,
      })),
      pendencias: (checklist?.pendencias ?? []).map((p) => ({
        ...p,
        tramitacoes: p.tramitacoes.map((t) => ({
          ...t,
          setorDe: t.setorDe?.name,
          setorPara: t.setorPara?.name,
        })),
      })),
      alteracoes: (checklist?.alteracoes ?? []).map((a) => ({
        ...a,
        itens: a._count.itens,
        registradaPor: a.registradaPor.name,
        responsavel: a.responsavel?.name,
        concluidaPor: a.concluidaPor?.name,
      })),
      aprovacoes: (checklist?.aprovacoes ?? []).map((a) => ({
        ...a,
        registradoPor: a.registradoPor.name,
      })),
      correcoes: checklist?.correcoes ?? [],
      recados: (checklist?.recados ?? []).map((r) => ({
        ...r,
        setorDe: r.setorDe?.name,
        setorPara: r.setorPara.name,
        parte: r.pendencia.parte,
      })),
      registros: registros.map((r) => ({
        em: r.createdAt,
        acao: r.action,
        autor: r.actorName,
        snapshot: snap(r.entitySnapshot),
      })),
    });

    const criado = snap(
      registros.find((r) => r.action === 'CHECKLIST_CREATED')?.entitySnapshot ??
        null,
    );
    const excluida = registros.find((r) => r.action === 'CHECKLIST_DELETED');
    return {
      op: {
        id,
        numero: checklist?.numero ?? null,
        referencia:
          checklist?.referencia ??
          texto(snap(excluida?.entitySnapshot ?? null)?.code) ??
          texto(criado?.code) ??
          '?',
        cliente: checklist?.client.name ?? texto(criado?.name) ?? null,
        status: checklist?.status ?? 'EXCLUIDA',
        excluidaEm: checklist ? null : (excluida?.createdAt ?? null),
      },
      ...linha,
    };
  }
}
