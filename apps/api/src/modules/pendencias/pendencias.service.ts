import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AcaoFluxo, Prisma, StatusChecklist, StatusPendencia } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { paraNumero } from '../checklists/dominio/avaliacao';
import { EFEITOS, STATUS_ATIVOS } from './dominio/efeitos';
import { descreverMotivo, problemasEmAberto } from './dominio/problemas';
import { ExecutarAcaoDto } from './dto/executar-acao.dto';
import { MoverPendenciaDto } from './dto/mover-pendencia.dto';

export interface CampoAcao {
  chave: string;
  rotulo: string;
  tipo: 'texto' | 'numero' | 'selecao';
  obrigatorio: boolean;
  /** opções do tipo `selecao` (ex. condição: "Alterou orçamento", "Cliente aprovou como está") */
  opcoes?: string[];
}

/** Aviso a disparar DEPOIS do commit (notificação + tempo real). */
export interface Aviso {
  setorId: string;
  checklistId: string;
  tipo: string;
  mensagem: string;
}

const INCLUDE_LISTA = {
  setorAtual: { select: { id: true, name: true } },
  checklist: {
    select: {
      id: true,
      numero: true,
      referencia: true,
      client: { select: { id: true, name: true } },
      status: true,
      versao: { select: { modelo: { select: { id: true, nome: true } } } },
    },
  },
  tramitacoes: { orderBy: { criadaEm: 'desc' }, take: 1 },
} satisfies Prisma.PendenciaInclude;

const ROTULO_CHECKLIST = (c: { referencia: string }) => `OP ${c.referencia}`;

@Injectable()
export class PendenciasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Quadro de pendências. `setorIds` limita aos setores informados (caixa de entrada). */
  listar(filtro: { ativas?: boolean; setorIds?: string[] }) {
    return this.prisma.pendencia.findMany({
      where: {
        status: filtro.ativas ? { in: STATUS_ATIVOS } : undefined,
        setorAtualId: filtro.setorIds ? { in: filtro.setorIds } : undefined,
      },
      orderBy: { atualizadaEm: 'asc' },
      include: INCLUDE_LISTA,
      take: filtro.ativas ? undefined : 200,
    });
  }

  async minhas(user: AuthenticatedUser) {
    return this.listar({ ativas: true, setorIds: await this.acessos.setoresExecutaveis(user) });
  }

  /** Ações que o usuário pode executar agora nesta pendência (vazio se não pode agir). */
  async acoesDisponiveis(id: string, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) return [];
    const nivel = await this.acessos.nivel(user, pendencia.setorAtualId);
    if (nivel !== 'EXECUTAR') return [];
    return this.prisma.acaoFluxo.findMany({
      where: { ativo: true, setorOrigemId: pendencia.setorAtualId, statusOrigem: { has: pendencia.status } },
      orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
      include: { setorDestino: { select: { id: true, name: true } } },
    });
  }

  async executar(id: string, acaoId: string, dto: ExecutarAcaoDto, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) throw new BadRequestException('Esta pendência já foi encerrada');

    const acao = await this.prisma.acaoFluxo.findUnique({ where: { id: acaoId } });
    if (
      !acao ||
      !acao.ativo ||
      acao.setorOrigemId !== pendencia.setorAtualId ||
      !acao.statusOrigem.includes(pendencia.status)
    ) {
      throw new BadRequestException('Esta ação não está disponível na situação atual da pendência');
    }
    await this.acessos.exigir(user, pendencia.setorAtualId);

    const comentario = dto.comentario?.trim() || undefined;
    if (acao.exigeComentario && !comentario) throw new BadRequestException(`"${acao.nome}" exige um comentário`);
    const dados = PendenciasService.validarCampos(acao, dto.dados ?? {});

    if (dto.versao && new Date(dto.versao).getTime() !== pendencia.atualizadaEm.getTime()) {
      throw new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
    }

    const resultado = await this.prisma.$transaction(async (tx) => {
      const res = await EFEITOS[acao.efeito]({ tx, pendencia, acao, comentario, dados });
      const encerrada = !STATUS_ATIVOS.includes(res.status);
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm },
        data: {
          status: res.status,
          setorAtualId: res.setorParaId ?? pendencia.setorAtualId,
          encerradaEm: encerrada ? new Date() : null,
        },
      });
      if (atualizou.count === 0) {
        throw new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
      }
      if (res.statusChecklist) {
        await tx.checklist.update({ where: { id: pendencia.checklistId }, data: { status: res.statusChecklist } });
      }
      await tx.tramitacao.create({
        data: {
          pendenciaId: id,
          acaoId: acao.id,
          descricao: acao.nome,
          autorId: user.id,
          autorNome: user.name,
          setorDeId: pendencia.setorAtualId,
          setorParaId: res.setorParaId,
          statusDe: pendencia.status,
          statusPara: res.status,
          comentario,
          dados: Object.keys(dados).length ? dados : undefined,
        },
      });
      return res;
    });

    const rotulo = ROTULO_CHECKLIST(pendencia.checklist);
    const detalhe = comentario ? ` — "${comentario}"` : '';
    if (resultado.setorParaId) {
      await this.despachar(
        [{ setorId: resultado.setorParaId, checklistId: pendencia.checklistId, tipo: 'PENDENCIA_RECEBIDA', mensagem: `${rotulo}: ${acao.nome}${detalhe}` }],
        user.id,
      );
    } else {
      await this.notifications.notify(pendencia.checklist.criadoPorId, pendencia.checklistId, 'PENDENCIA_ENCERRADA', `${rotulo}: ${acao.nome}${detalhe}`);
      this.realtime.emitChecklistAtualizado(pendencia.checklistId);
    }

    await this.auditLog.log({
      actor: user,
      action: 'PENDENCIA_ACAO',
      entityType: 'Pendencia',
      entityId: id,
      entitySnapshot: { code: `#${pendencia.checklist.numero}`, name: acao.nome, note: comentario },
    });
    return { status: resultado.status, setorAtualId: resultado.setorParaId ?? pendencia.setorAtualId };
  }

  /**
   * Repassa a pendência para outro setor (arrastar o cartão no quadro): fica ABERTA com o setor
   * escolhido, que é avisado. Quem repassa precisa executar no setor em que ela está. Com rodada
   * aberta para revisão não dá — o setor está refazendo o checklist; ao concluir, volta sozinha.
   */
  async mover(id: string, dto: MoverPendenciaDto, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) throw new BadRequestException('Esta pendência já foi encerrada');
    if (pendencia.status === StatusPendencia.EM_REVISAO) {
      throw new BadRequestException('O checklist está sendo refeito (rodada aberta) — conclua a revisão antes de repassar');
    }
    if (dto.setorId === pendencia.setorAtualId) throw new BadRequestException('A pendência já está neste setor');
    const destino = await this.prisma.sector.findUnique({ where: { id: dto.setorId }, select: { id: true, name: true } });
    if (!destino) throw new NotFoundException('Setor não encontrado');
    await this.acessos.exigir(user, pendencia.setorAtualId);

    const conflito = () => new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
    if (dto.versao && new Date(dto.versao).getTime() !== pendencia.atualizadaEm.getTime()) throw conflito();

    const comentario = dto.comentario?.trim() || undefined;
    const descricao = `Repassada para ${destino.name}`;
    await this.prisma.$transaction(async (tx) => {
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm },
        data: { status: StatusPendencia.ABERTA, setorAtualId: destino.id, encerradaEm: null },
      });
      if (atualizou.count === 0) throw conflito();
      await tx.tramitacao.create({
        data: {
          pendenciaId: id,
          descricao,
          autorId: user.id,
          autorNome: user.name,
          setorDeId: pendencia.setorAtualId,
          setorParaId: destino.id,
          statusDe: pendencia.status,
          statusPara: StatusPendencia.ABERTA,
          comentario,
        },
      });
    });

    const detalhe = comentario ? ` — "${comentario}"` : '';
    await this.despachar(
      [{ setorId: destino.id, checklistId: pendencia.checklistId, tipo: 'PENDENCIA_RECEBIDA', mensagem: `${ROTULO_CHECKLIST(pendencia.checklist)}: ${descricao}${detalhe}` }],
      user.id,
    );
    await this.auditLog.log({
      actor: user,
      action: 'PENDENCIA_ACAO',
      entityType: 'Pendencia',
      entityId: id,
      entitySnapshot: { code: `#${pendencia.checklist.numero}`, name: descricao, note: comentario },
    });
    return { status: StatusPendencia.ABERTA, setorAtualId: destino.id };
  }

  /**
   * Chamado na MESMA transação que concluiu uma rodada. Todo checklist concluído vai para o
   * setor de conferência do modelo (PCP), que confere com o orçamento no ERP — com ou sem
   * problema. Numa revisão, a mesma tramitação volta para o PCP.
   */
  async aposConcluirRodada(tx: Prisma.TransactionClient, rodadaId: string, user: AuthenticatedUser, problemaArquivo?: string): Promise<Aviso[]> {
    const rodada = await tx.rodada.findUniqueOrThrow({
      where: { id: rodadaId },
      include: {
        respostas: { include: { item: true } },
        checklist: { include: { versao: { include: { modelo: true } } } },
      },
    });
    const { checklist } = rodada;
    const setorPcp = checklist.versao.modelo.setorPendenciaId;
    const abertos = problemasEmAberto(rodada.respostas);
    const temProblema = abertos.length > 0 || !!problemaArquivo;
    const motivo = temProblema
      ? descreverMotivo(abertos, rodada.respostas, problemaArquivo)
      : 'Checklist concluído — conferir com o orçamento no ERP';
    const rotulo = ROTULO_CHECKLIST(checklist);
    const ativa = await tx.pendencia.findFirst({ where: { checklistId: checklist.id, status: { in: STATUS_ATIVOS } } });
    const autor = { autorId: user.id, autorNome: user.name };

    if (ativa) {
      // revisão (pedida pelo PCP ou arquivo novo): a mesma tramitação volta para o PCP conferir
      await tx.pendencia.update({ where: { id: ativa.id }, data: { status: StatusPendencia.ABERTA, setorAtualId: setorPcp, motivo, encerradaEm: null } });
      await tx.tramitacao.create({
        data: {
          pendenciaId: ativa.id,
          descricao: `Rodada ${rodada.numero} concluída — enviada para conferência`,
          ...autor,
          setorDeId: rodada.setorId,
          setorParaId: setorPcp,
          statusDe: ativa.status,
          statusPara: StatusPendencia.ABERTA,
          comentario: motivo,
        },
      });
    } else {
      const pendencia = await tx.pendencia.create({ data: { checklistId: checklist.id, rodadaOrigemId: rodada.id, setorAtualId: setorPcp, motivo } });
      await tx.tramitacao.create({
        data: {
          pendenciaId: pendencia.id,
          descricao: 'Checklist concluído — enviado para conferência',
          ...autor,
          setorDeId: rodada.setorId,
          setorParaId: setorPcp,
          statusPara: StatusPendencia.ABERTA,
          comentario: motivo,
        },
      });
    }
    await tx.checklist.update({ where: { id: checklist.id }, data: { status: StatusChecklist.COM_PENDENCIA } });
    return [
      {
        setorId: setorPcp,
        checklistId: checklist.id,
        tipo: 'CONFERENCIA_PCP',
        mensagem: `${rotulo} pronto para conferência${temProblema ? ` — ${motivo}` : ''}`,
      },
    ];
  }

  /** Notifica os setores e avisa as telas abertas — sempre depois do commit. */
  async despachar(avisos: Aviso[], autorId: string) {
    for (const a of avisos) {
      await this.notifications.notifySetor(a.setorId, a.checklistId, a.tipo, a.mensagem, autorId);
    }
    for (const checklistId of new Set(avisos.map((a) => a.checklistId))) {
      this.realtime.emitChecklistAtualizado(checklistId);
    }
  }

  private async buscar(id: string) {
    const pendencia = await this.prisma.pendencia.findUnique({
      where: { id },
      include: { checklist: { select: { id: true, numero: true, referencia: true, criadoPorId: true } } },
    });
    if (!pendencia) throw new NotFoundException('Pendência não encontrada');
    return pendencia;
  }

  /** Só as chaves cadastradas na ação entram; obrigatórios e números são conferidos. */
  private static validarCampos(acao: AcaoFluxo, recebidos: Record<string, string>): Record<string, string> {
    const campos = (acao.campos as unknown as CampoAcao[]) ?? [];
    const dados: Record<string, string> = {};
    for (const campo of campos) {
      const valor = String(recebidos[campo.chave] ?? '').trim();
      if (!valor) {
        if (campo.obrigatorio) throw new BadRequestException(`Informe "${campo.rotulo}"`);
        continue;
      }
      if (campo.tipo === 'numero' && paraNumero(valor) === null) {
        throw new BadRequestException(`"${campo.rotulo}" precisa ser um número`);
      }
      if (campo.tipo === 'selecao' && !(campo.opcoes ?? []).includes(valor)) {
        throw new BadRequestException(`"${campo.rotulo}": escolha uma das opções`);
      }
      dados[campo.chave] = valor;
    }
    return dados;
  }
}
