import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AcaoFluxo, CanalAviso, PartePendencia, Prisma, StatusChecklist, StatusPendencia } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditLogService } from '../audit-log/audit-log.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { paraNumero } from '../checklists/dominio/avaliacao';
import { EFEITOS, STATUS_ATIVOS } from './dominio/efeitos';
import { descreverMotivo, MOTIVO_SEM_PROBLEMA, partesDoProblema, problemasEmAberto } from './dominio/problemas';
import { ExecutarAcaoDto } from './dto/executar-acao.dto';
import { MoverPendenciaDto } from './dto/mover-pendencia.dto';
import { ClienteAvisadoDto } from './dto/cliente-avisado.dto';
import { SepararPendenciaDto } from './dto/separar-pendencia.dto';
import { SITUACAO_APROVACAO } from '../checklists/situacao-aprovacao';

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
  /** null = OP que não existe mais (excluída) */
  checklistId: string | null;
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
      // pasta da OP: o "Registrar alteração" que abre ao arrastar "aguardando arquivo" para a pré
      enderecoRede: true,
      client: { select: { id: true, name: true } },
      status: true,
      versao: { select: { modelo: { select: { id: true, nome: true, setorPreenchimentoId: true } } } },
      ...SITUACAO_APROVACAO,
    },
  },
  tramitacoes: { orderBy: { criadaEm: 'desc' }, take: 1 },
  // recados de outro setor ainda sem "ciente": destacam o card no quadro
  recados: {
    where: { cienteEm: null },
    orderBy: { criadoEm: 'asc' },
    select: { id: true, texto: true, autorNome: true, criadoEm: true, setorDe: { select: { id: true, name: true } } },
  },
} satisfies Prisma.PendenciaInclude;

const ROTULO_CHECKLIST = (c: { referencia: string }) => `OP ${c.referencia}`;

const NOME_PARTE: Record<PartePendencia, string> = { GERAL: '', ARQUIVO: 'arquivo', ESTRUTURA: 'estrutura' };

/** Zera o "cliente avisado" (problema novo ou desfazer). */
const SEM_AVISO = { clienteAvisadoEm: null, clienteAvisadoPor: null, clienteAvisadoCanal: null, clienteAvisadoObs: null };

export const CANAL_AVISO: Record<CanalAviso, string> = {
  EMAIL: 'por e-mail',
  TELEFONE: 'por telefone',
  WHATSAPP: 'pelo WhatsApp',
  PESSOALMENTE: 'pessoalmente',
  OUTRO: '',
};

/** marca na tramitação do aviso, para o "desfazer" achar o que mudou */
const TIPO_AVISO = 'CLIENTE_AVISADO';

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
  async listar(filtro: { ativas?: boolean; setorIds?: string[] }) {
    const lista = await this.prisma.pendencia.findMany({
      where: {
        status: filtro.ativas ? { in: STATUS_ATIVOS } : undefined,
        setorAtualId: filtro.setorIds ? { in: filtro.setorIds } : undefined,
      },
      orderBy: { atualizadaEm: 'asc' },
      include: INCLUDE_LISTA,
      take: filtro.ativas ? undefined : 200,
    });
    // botão "Separar" no card: pendência única com problema (a outra parte pode ser descrita na hora)
    return lista.map((p) => ({
      ...p,
      podeSeparar: p.parte === PartePendencia.GERAL && STATUS_ATIVOS.includes(p.status) && p.status !== StatusPendencia.EM_REVISAO && p.motivo !== MOTIVO_SEM_PROBLEMA,
    }));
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
          // ação que tira de "aguardando arquivo" (arquivo chegou): o aviso daquele problema acabou
          ...(pendencia.status === StatusPendencia.AGUARDANDO_ARQUIVO && res.status !== pendencia.status ? { avisarClienteDesde: null, ...SEM_AVISO } : {}),
        },
      });
      if (atualizou.count === 0) {
        throw new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
      }
      if (res.statusChecklist) await this.statusDaOp(tx, pendencia, res, user);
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
    const descricao = `Repassada para ${destino.name}${dto.avisarCliente ? ' — avisar o cliente' : ''}`;
    await this.prisma.$transaction(async (tx) => {
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm },
        data: {
          status: StatusPendencia.ABERTA,
          setorAtualId: destino.id,
          encerradaEm: null,
          // marcado no repasse: problema novo a avisar (recomeça mesmo se já tinha avisado antes);
          // saindo de "aguardando arquivo": o arquivo chegou, o aviso daquele problema acabou
          ...(dto.avisarCliente
            ? { avisarClienteDesde: new Date(), ...SEM_AVISO }
            : pendencia.status === StatusPendencia.AGUARDANDO_ARQUIVO
              ? { avisarClienteDesde: null, ...SEM_AVISO }
              : {}),
        },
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
   * "Cliente avisado": quem está com a OP avisou o cliente do problema (e-mail, telefone… fora do
   * sistema). Fica na pendência (barra verde no quadro) e na tramitação (linha do tempo da OP).
   * Opcional: já passa para "Aguardando arquivo do cliente".
   */
  async clienteAvisado(id: string, dto: ClienteAvisadoDto, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) throw new BadRequestException('Esta pendência já foi encerrada');
    if (pendencia.clienteAvisadoEm) throw new BadRequestException(`O cliente já foi avisado por ${pendencia.clienteAvisadoPor ?? 'alguém'}`);
    if (!pendencia.setorAtual.avisaCliente) {
      throw new BadRequestException(`${pendencia.setorAtual.name} não fala com o cliente — quem avisa é a Recepção/Pré-impressão (Configurações › Setores)`);
    }
    await this.acessos.exigir(user, pendencia.setorAtualId);
    const conflito = () => new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
    if (dto.versao && new Date(dto.versao).getTime() !== pendencia.atualizadaEm.getTime()) throw conflito();

    const observacao = dto.observacao?.trim() || null;
    // "aguardando arquivo" só sai de uma decisão em aberto (em revisão a pré está refazendo)
    const statusPara = dto.aguardarArquivo && pendencia.status === StatusPendencia.ABERTA ? StatusPendencia.AGUARDANDO_ARQUIVO : pendencia.status;
    const descricao = ['Cliente avisado', CANAL_AVISO[dto.canal]].filter(Boolean).join(' ') + (statusPara !== pendencia.status ? ' — aguardando arquivo do cliente' : '');
    const agora = new Date();

    await this.prisma.$transaction(async (tx) => {
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm, clienteAvisadoEm: null },
        data: {
          status: statusPara,
          // avisar sem estar marcado (conferência simples) também vale: passa a contar daqui
          avisarClienteDesde: pendencia.avisarClienteDesde ?? agora,
          clienteAvisadoEm: agora,
          clienteAvisadoPor: user.name,
          clienteAvisadoCanal: dto.canal,
          clienteAvisadoObs: observacao,
        },
      });
      if (atualizou.count === 0) throw conflito();
      await tx.tramitacao.create({
        data: {
          pendenciaId: id,
          descricao,
          autorId: user.id,
          autorNome: user.name,
          setorDeId: pendencia.setorAtualId,
          statusDe: pendencia.status,
          statusPara,
          comentario: observacao,
          dados: { tipo: TIPO_AVISO, canal: dto.canal },
        },
      });
    });

    this.realtime.emitChecklistAtualizado(pendencia.checklistId);
    await this.auditLog.log({
      actor: user,
      action: 'PENDENCIA_ACAO',
      entityType: 'Pendencia',
      entityId: id,
      entitySnapshot: { code: `#${pendencia.checklist.numero}`, name: descricao, note: observacao ?? undefined },
    });
    return { status: statusPara, clienteAvisadoEm: agora };
  }

  /** Desfaz o "cliente avisado" (clique errado): volta a barra laranja e o status que mudou junto. */
  async desfazerAviso(id: string, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) throw new BadRequestException('Esta pendência já foi encerrada');
    if (!pendencia.clienteAvisadoEm) throw new BadRequestException('O cliente não está marcado como avisado');
    await this.acessos.exigir(user, pendencia.setorAtualId);

    // o aviso que está valendo: se ele passou para "aguardando arquivo" e nada mudou depois, volta
    const ultima = await this.prisma.tramitacao.findFirst({ where: { pendenciaId: id }, orderBy: { criadaEm: 'desc' } });
    const doAviso = (ultima?.dados as { tipo?: string } | null)?.tipo === TIPO_AVISO;
    const statusPara = doAviso && ultima!.statusDe && ultima!.statusPara === pendencia.status ? ultima!.statusDe : pendencia.status;

    await this.prisma.$transaction(async (tx) => {
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm },
        data: { status: statusPara, ...SEM_AVISO },
      });
      if (atualizou.count === 0) throw new ConflictException('A pendência foi alterada por outra pessoa — recarregue a tela');
      await tx.tramitacao.create({
        data: {
          pendenciaId: id,
          descricao: `Aviso ao cliente desfeito (estava: avisado por ${pendencia.clienteAvisadoPor ?? '—'})`,
          autorId: user.id,
          autorNome: user.name,
          setorDeId: pendencia.setorAtualId,
          statusDe: pendencia.status,
          statusPara,
          dados: { tipo: 'AVISO_DESFEITO' },
        },
      });
    });
    this.realtime.emitChecklistAtualizado(pendencia.checklistId);
    return { status: statusPara };
  }

  /**
   * Situação da OP depois de uma ação: só fica aprovada quando não sobra outra parte em aberto
   * (pendência separada em arquivo e estrutura); cancelar a OP encerra também as outras partes.
   */
  private async statusDaOp(
    tx: Prisma.TransactionClient,
    pendencia: { id: string; checklistId: string },
    res: { status: StatusPendencia; statusChecklist?: StatusChecklist },
    user: AuthenticatedUser,
  ) {
    const outras = await tx.pendencia.findMany({
      where: { checklistId: pendencia.checklistId, id: { not: pendencia.id }, status: { in: STATUS_ATIVOS } },
    });
    if (res.status === StatusPendencia.CANCELADA) {
      for (const o of outras) {
        await tx.pendencia.update({ where: { id: o.id }, data: { status: StatusPendencia.CANCELADA, encerradaEm: new Date() } });
        await tx.tramitacao.create({
          data: {
            pendenciaId: o.id,
            descricao: 'Cancelada junto com a OP',
            autorId: user.id,
            autorNome: user.name,
            setorDeId: o.setorAtualId,
            statusDe: o.status,
            statusPara: StatusPendencia.CANCELADA,
          },
        });
      }
    } else if (res.statusChecklist === StatusChecklist.APROVADO && outras.length) {
      return; // a outra parte ainda está em aberto: a OP continua com pendência
    }
    await tx.checklist.update({ where: { id: pendencia.checklistId }, data: { status: res.statusChecklist } });
  }

  /**
   * Cliente aprovou os arquivos (registro de aprovação): encerra a pendência do ARQUIVO que
   * esperava por ele — a da estrutura é do PCP/Comercial e segue. Devolve quantas encerrou.
   */
  async encerrarArquivoPorAprovacao(tx: Prisma.TransactionClient, checklistId: string, descricao: string, user: AuthenticatedUser) {
    const ativas = await tx.pendencia.findMany({
      where: { checklistId, parte: PartePendencia.ARQUIVO, status: { in: [StatusPendencia.ABERTA, StatusPendencia.AGUARDANDO_ARQUIVO] } },
    });
    for (const p of ativas) {
      await tx.pendencia.update({ where: { id: p.id }, data: { status: StatusPendencia.RESOLVIDA, encerradaEm: new Date() } });
      await tx.tramitacao.create({
        data: {
          pendenciaId: p.id,
          descricao,
          autorId: user.id,
          autorNome: user.name,
          setorDeId: p.setorAtualId,
          statusDe: p.status,
          statusPara: StatusPendencia.RESOLVIDA,
          dados: { tipo: 'APROVACAO_CLIENTE' },
        },
      });
      await this.statusDaOp(tx, p, { status: StatusPendencia.RESOLVIDA, statusChecklist: StatusChecklist.APROVADO }, user);
    }
    return ativas.length;
  }

  /**
   * REV concluída pela pré: a arte nova precisa da aprovação do cliente. Sem aprovação desta
   * versão, o card do ARQUIVO volta para a conferência (setor do arquivo no modelo — ex.
   * Recepção) e a OP volta a "em conferência"; registrar a aprovação fecha o card de novo.
   * Reaproveita o card do arquivo (histórico junto); se a OP nunca teve um, abre um novo.
   */
  async revisaoParaAprovacao(checklistId: string, revisao: number, user: AuthenticatedUser) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id: checklistId },
      select: {
        id: true,
        referencia: true,
        status: true,
        versao: { select: { modelo: { select: { setorArquivoId: true, setorPendenciaId: true } } } },
        aprovacoes: { where: { desfeitaEm: null }, orderBy: { registradoEm: 'desc' }, take: 1, select: { resultado: true, revisao: true } },
        rodadas: { orderBy: { numero: 'desc' }, take: 1, select: { id: true, setorId: true } },
      },
    });
    // cancelada não volta; em preenchimento a própria conclusão do checklist leva à conferência
    const fora: StatusChecklist[] = [StatusChecklist.CANCELADO, StatusChecklist.EM_PREENCHIMENTO];
    if (!checklist || fora.includes(checklist.status) || !checklist.rodadas.length) return null;
    const ultima = checklist.aprovacoes[0];
    if (ultima && ultima.revisao >= revisao && ultima.resultado !== 'REPROVADO') return null; // já aprovada

    const motivo = `REV${revisao} concluída — enviar ao cliente para aprovação`;
    const autor = { autorId: user.id, autorNome: user.name };
    const agora = new Date();
    const aviso = { avisarClienteDesde: agora, ...SEM_AVISO };
    const modelo = checklist.versao.modelo;

    const resultado = await this.prisma.$transaction(async (tx) => {
      const ativa = await tx.pendencia.findFirst({
        where: { checklistId, status: { in: STATUS_ATIVOS }, parte: { in: [PartePendencia.ARQUIVO, PartePendencia.GERAL] } },
        orderBy: { abertaEm: 'desc' },
      });
      if (ativa) {
        // o card já está andando: registra a REV nele e volta a pedir o aviso ao cliente
        await tx.pendencia.update({
          where: { id: ativa.id },
          data: {
            // card único (GERAL) guarda também a estrutura: não troca o motivo
            motivo: ativa.parte === PartePendencia.ARQUIVO ? motivo : ativa.motivo,
            ...aviso,
            status: ativa.status === StatusPendencia.AGUARDANDO_ARQUIVO ? StatusPendencia.ABERTA : ativa.status,
          },
        });
        await tx.tramitacao.create({
          data: {
            pendenciaId: ativa.id,
            descricao: `REV${revisao} concluída — aguardando aprovação do cliente`,
            ...autor,
            setorDeId: ativa.setorAtualId,
            setorParaId: ativa.setorAtualId,
            statusDe: ativa.status,
            statusPara: ativa.status === StatusPendencia.AGUARDANDO_ARQUIVO ? StatusPendencia.ABERTA : ativa.status,
            comentario: motivo,
          },
        });
        return { pendenciaId: ativa.id, setorId: ativa.setorAtualId };
      }
      const anterior = await tx.pendencia.findFirst({
        where: { checklistId, parte: PartePendencia.ARQUIVO },
        orderBy: { abertaEm: 'desc' },
      });
      const para = modelo.setorArquivoId ?? anterior?.setorAtualId ?? modelo.setorPendenciaId;
      let pendenciaId: string;
      if (anterior) {
        await tx.pendencia.update({
          where: { id: anterior.id },
          data: { status: StatusPendencia.ABERTA, setorAtualId: para, motivo, encerradaEm: null, ...aviso },
        });
        pendenciaId = anterior.id;
      } else {
        const nova = await tx.pendencia.create({
          data: { checklistId, rodadaOrigemId: checklist.rodadas[0].id, setorAtualId: para, motivo, parte: PartePendencia.ARQUIVO, ...aviso },
        });
        pendenciaId = nova.id;
      }
      await tx.tramitacao.create({
        data: {
          pendenciaId,
          descricao: `REV${revisao} concluída — voltou para aprovação do cliente`,
          ...autor,
          setorDeId: anterior?.setorAtualId ?? checklist.rodadas[0].setorId,
          setorParaId: para,
          statusDe: anterior?.status ?? null,
          statusPara: StatusPendencia.ABERTA,
          comentario: motivo,
        },
      });
      await tx.checklist.update({ where: { id: checklistId }, data: { status: StatusChecklist.COM_PENDENCIA } });
      return { pendenciaId, setorId: para };
    });
    await this.despachar(
      [{ setorId: resultado.setorId, checklistId, tipo: 'PENDENCIA_RECEBIDA', mensagem: `OP ${checklist.referencia}: ${motivo}` }],
      user.id,
    );
    return resultado;
  }

  /** Setores que podem receber uma parte separada: o próprio setor e os destinos dos fluxos dele. */
  private async idsDestinoSeparar(setorAtualId: string): Promise<Set<string>> {
    const acoes = await this.prisma.acaoFluxo.findMany({
      where: { ativo: true, setorOrigemId: setorAtualId, setorDestinoId: { not: null } },
      select: { setorDestinoId: true },
    });
    return new Set([setorAtualId, ...acoes.map((a) => a.setorDestinoId!)]);
  }

  async destinosDoSetor(setorId: string) {
    const ids = await this.idsDestinoSeparar(setorId);
    return this.prisma.sector.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  async destinosSeparar(id: string, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    await this.acessos.exigir(user, pendencia.setorAtualId);
    const ids = await this.idsDestinoSeparar(pendencia.setorAtualId);
    const setores = await this.prisma.sector.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
    const sugestao = await this.partesDaUltimaRodada(pendencia.checklistId);
    return { setorAtualId: pendencia.setorAtualId, setores, motivoArquivo: sugestao.arquivo ?? '', motivoEstrutura: sugestao.estrutura ?? '' };
  }

  /** O que a última rodada concluída diz de cada parte (arquivo: ficha; estrutura: itens com problema). */
  private async partesDaUltimaRodada(checklistId: string) {
    const rodada = await this.prisma.rodada.findFirst({
      where: { checklistId, concluidaEm: { not: null } },
      orderBy: { numero: 'desc' },
      include: { respostas: { include: { item: true } } },
    });
    if (!rodada) return {};
    const problemaArquivo = (rodada.fichaSnapshot as { problemasArquivo?: string | null } | null)?.problemasArquivo?.trim() || undefined;
    const abertos = problemasEmAberto(rodada.respostas);
    const divergencias = rodada.divergenciasOrcado;
    return {
      arquivo: problemaArquivo ? descreverMotivo([], [], problemaArquivo) : undefined,
      estrutura: abertos.length || divergencias.length ? descreverMotivo(abertos, rodada.respostas, undefined, divergencias) : undefined,
    };
  }

  /**
   * Correção do checklist concluído: o motivo das pendências abertas acompanha o que foi corrigido
   * (ex.: "Problemas no arquivo" incluído depois). Setor e status não mudam; problema novo de
   * arquivo liga o "avisar o cliente".
   */
  async aposCorrigir(tx: Prisma.TransactionClient, checklistId: string, rodadaId: string, problemaArquivo?: string) {
    const respostas = await tx.resposta.findMany({ where: { rodadaId }, include: { item: true } });
    const { divergenciasOrcado: divergencias } = await tx.rodada.findUniqueOrThrow({ where: { id: rodadaId }, select: { divergenciasOrcado: true } });
    const abertos = problemasEmAberto(respostas);
    const partes = partesDoProblema(abertos, respostas, problemaArquivo, divergencias);
    const ativas = await tx.pendencia.findMany({ where: { checklistId, status: { in: STATUS_ATIVOS } } });
    for (const p of ativas) {
      const nova =
        p.parte === PartePendencia.GERAL
          ? partes.length > 1
            ? { motivo: descreverMotivo(abertos, respostas, problemaArquivo, divergencias), avisarCliente: true }
            : partes[0]
          : (partes.find((x) => x.parte === p.parte || x.casaCom === p.parte) ?? null);
      if (!nova || nova.motivo === p.motivo) continue;
      await tx.pendencia.update({
        where: { id: p.id },
        data: { motivo: nova.motivo, ...(nova.avisarCliente && !p.avisarClienteDesde ? { avisarClienteDesde: new Date() } : {}) },
      });
    }
  }

  /**
   * Separa a pendência que junta problema de arquivo e de estrutura: a original fica com a
   * estrutura (e o histórico); o arquivo vira uma pendência nova, com o aviso ao cliente. Cada
   * parte vai para o setor escolhido entre os fluxos do setor atual e anda sozinha no quadro.
   */
  async separar(id: string, dto: SepararPendenciaDto, user: AuthenticatedUser) {
    const pendencia = await this.buscar(id);
    if (!STATUS_ATIVOS.includes(pendencia.status)) throw new BadRequestException('Esta pendência já foi encerrada');
    if (pendencia.status === StatusPendencia.EM_REVISAO) {
      throw new BadRequestException('O checklist está sendo refeito (rodada aberta) — conclua a revisão antes de separar');
    }
    if (pendencia.parte !== PartePendencia.GERAL) throw new BadRequestException('Esta pendência já foi separada');
    await this.acessos.exigir(user, pendencia.setorAtualId);
    const conflito = () => new ConflictException('A pendência foi alterada por outra pessoa enquanto você decidia — recarregue a tela');
    if (dto.versao && new Date(dto.versao).getTime() !== pendencia.atualizadaEm.getTime()) throw conflito();

    // o que a conferência registrou; o que não está registrado (ex.: páginas só num comentário) se descreve na hora
    const sugestao = await this.partesDaUltimaRodada(pendencia.checklistId);
    const motivoArquivo = dto.motivoArquivo?.trim() || sugestao.arquivo;
    const motivoEstrutura = dto.motivoEstrutura?.trim() || sugestao.estrutura;
    if (!motivoArquivo) throw new BadRequestException('Descreva o problema de arquivo');
    if (!motivoEstrutura) throw new BadRequestException('Descreva o problema de estrutura (ex.: nº de páginas não bate com o orçado)');
    const arquivo = { motivo: motivoArquivo };
    const estrutura = { motivo: motivoEstrutura };
    const permitidos = await this.idsDestinoSeparar(pendencia.setorAtualId);
    if (!permitidos.has(dto.setorArquivoId) || !permitidos.has(dto.setorEstruturaId)) {
      throw new BadRequestException('Escolha setores dos fluxos cadastrados para este setor (Configurações › Fluxo)');
    }
    const setores = await this.prisma.sector.findMany({ where: { id: { in: [dto.setorArquivoId, dto.setorEstruturaId] } }, select: { id: true, name: true } });
    const nome = (sid: string) => setores.find((s) => s.id === sid)?.name ?? '—';
    const comentario = dto.comentario?.trim() || undefined;
    const autor = { autorId: user.id, autorNome: user.name };

    // o aviso ao cliente é do arquivo: segue o que já estava (inclusive "avisado"); sem aviso, marca agora
    const avisoArquivo = pendencia.clienteAvisadoEm || dto.avisarCliente === false
      ? {
          avisarClienteDesde: pendencia.avisarClienteDesde,
          clienteAvisadoEm: pendencia.clienteAvisadoEm,
          clienteAvisadoPor: pendencia.clienteAvisadoPor,
          clienteAvisadoCanal: pendencia.clienteAvisadoCanal,
          clienteAvisadoObs: pendencia.clienteAvisadoObs,
        }
      : { avisarClienteDesde: pendencia.avisarClienteDesde ?? new Date(), ...SEM_AVISO };
    // "aguardando arquivo" é do arquivo; a estrutura volta a ser uma decisão em aberto
    const statusArquivo = pendencia.status === StatusPendencia.AGUARDANDO_ARQUIVO ? pendencia.status : StatusPendencia.ABERTA;

    const nova = await this.prisma.$transaction(async (tx) => {
      const atualizou = await tx.pendencia.updateMany({
        where: { id, atualizadaEm: pendencia.atualizadaEm, parte: PartePendencia.GERAL },
        data: {
          parte: PartePendencia.ESTRUTURA,
          motivo: estrutura.motivo,
          setorAtualId: dto.setorEstruturaId,
          status: StatusPendencia.ABERTA,
          avisarClienteDesde: null,
          ...SEM_AVISO,
        },
      });
      if (atualizou.count === 0) throw conflito();
      await tx.tramitacao.create({
        data: {
          pendenciaId: id,
          descricao: `Separada — estrutura com ${nome(dto.setorEstruturaId)}; arquivo em pendência própria com ${nome(dto.setorArquivoId)}`,
          ...autor,
          setorDeId: pendencia.setorAtualId,
          setorParaId: dto.setorEstruturaId,
          statusDe: pendencia.status,
          statusPara: StatusPendencia.ABERTA,
          comentario,
          dados: { tipo: 'SEPARADA', parte: PartePendencia.ESTRUTURA },
        },
      });
      const criada = await tx.pendencia.create({
        data: {
          checklistId: pendencia.checklistId,
          rodadaOrigemId: pendencia.rodadaOrigemId,
          setorAtualId: dto.setorArquivoId,
          status: statusArquivo,
          motivo: arquivo.motivo,
          parte: PartePendencia.ARQUIVO,
          abertaEm: pendencia.abertaEm,
          ...avisoArquivo,
        },
      });
      await tx.tramitacao.create({
        data: {
          pendenciaId: criada.id,
          descricao: `Separada da pendência da estrutura — arquivo com ${nome(dto.setorArquivoId)}`,
          ...autor,
          setorDeId: pendencia.setorAtualId,
          setorParaId: dto.setorArquivoId,
          statusDe: pendencia.status,
          statusPara: statusArquivo,
          comentario,
          dados: { tipo: 'SEPARADA', parte: PartePendencia.ARQUIVO, origem: id },
        },
      });
      return criada;
    });

    const rotulo = ROTULO_CHECKLIST(pendencia.checklist);
    const avisos: Aviso[] = [];
    for (const [sid, parte] of [
      [dto.setorEstruturaId, 'estrutura'],
      [dto.setorArquivoId, 'arquivo'],
    ] as const) {
      if (sid !== pendencia.setorAtualId) {
        avisos.push({ setorId: sid, checklistId: pendencia.checklistId, tipo: 'PENDENCIA_RECEBIDA', mensagem: `${rotulo}: pendência de ${parte} separada para ${nome(sid)}` });
      }
    }
    await this.despachar(avisos, user.id);
    this.realtime.emitChecklistAtualizado(pendencia.checklistId);
    await this.auditLog.log({
      actor: user,
      action: 'PENDENCIA_ACAO',
      entityType: 'Pendencia',
      entityId: id,
      entitySnapshot: { code: `#${pendencia.checklist.numero}`, name: `Separada: estrutura → ${nome(dto.setorEstruturaId)}, arquivo → ${nome(dto.setorArquivoId)}`, note: comentario },
    });
    return { estruturaId: id, arquivoId: nova.id };
  }

  /**
   * Chamado na MESMA transação que concluiu uma rodada. Todo checklist concluído vai para o
   * setor de conferência do modelo (PCP), que confere com o orçamento no ERP — com ou sem
   * problema. Numa revisão, a mesma tramitação volta para o PCP. Problema de arquivo E de
   * estrutura abre (ou mantém) duas pendências, uma para cada parte.
   */
  async aposConcluirRodada(
    tx: Prisma.TransactionClient,
    rodadaId: string,
    user: AuthenticatedUser,
    problemaArquivo?: string,
    /** separada: quem conclui escolhe o setor de cada parte (entre os fluxos da conferência) */
    destinos: Partial<Record<PartePendencia, string | undefined>> = {},
  ): Promise<Aviso[]> {
    const rodada = await tx.rodada.findUniqueOrThrow({
      where: { id: rodadaId },
      include: {
        respostas: { include: { item: true } },
        checklist: { include: { versao: { include: { modelo: true } } } },
      },
    });
    const { checklist } = rodada;
    const setorPcp = checklist.versao.modelo.setorPendenciaId;
    const partes = partesDoProblema(problemasEmAberto(rodada.respostas), rodada.respostas, problemaArquivo, rodada.divergenciasOrcado);
    const rotulo = ROTULO_CHECKLIST(checklist);
    const autor = { autorId: user.id, autorNome: user.name };
    // a que pediu a revisão primeiro, depois as mais antigas
    const restantes = (
      await tx.pendencia.findMany({ where: { checklistId: checklist.id, status: { in: STATUS_ATIVOS } }, orderBy: { abertaEm: 'asc' } })
    ).sort((a, b) => Number(b.status === StatusPendencia.EM_REVISAO) - Number(a.status === StatusPendencia.EM_REVISAO));
    const avisos: Aviso[] = [];
    // sem escolha na tela, vale o padrão do modelo; o modelo também libera os seus setores
    const { setorArquivoId, setorEstruturaId } = checklist.versao.modelo;
    destinos = { ARQUIVO: destinos.ARQUIVO || setorArquivoId || undefined, ESTRUTURA: destinos.ESTRUTURA || setorEstruturaId || undefined };
    const permitidos = Object.values(destinos).some(Boolean) ? await this.idsDestinoSeparar(setorPcp) : new Set<string>();
    for (const id of [setorArquivoId, setorEstruturaId]) if (id) permitidos.add(id);
    const setores = new Map((await tx.sector.findMany({ where: { id: { in: [...permitidos] } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));

    for (const parte of partes) {
      const escolhido = destinos[parte.parte];
      const para = escolhido && permitidos.has(escolhido) ? escolhido : setorPcp;
      // "enviado para conferência" (padrão) ou "enviado para Recepção" (escolhido na conclusão)
      const destinoTexto = para === setorPcp ? 'conferência' : (setores.get(para) ?? 'outro setor');
      const casa = (tipo?: PartePendencia) => restantes.findIndex((a) => a.parte === tipo);
      const i = [casa(parte.parte), casa(parte.casaCom), 0].find((n) => n >= 0)!;
      const [ativa] = restantes.splice(i, 1);
      const nome = NOME_PARTE[parte.parte];
      // problema novo → avisar o cliente de novo (o aviso anterior era de outro problema)
      const aviso = { avisarClienteDesde: parte.avisarCliente ? new Date() : null, ...SEM_AVISO };
      if (!ativa) {
        const pendencia = await tx.pendencia.create({
          data: { checklistId: checklist.id, rodadaOrigemId: rodada.id, setorAtualId: para, motivo: parte.motivo, parte: parte.parte, ...aviso },
        });
        await tx.tramitacao.create({
          data: {
            pendenciaId: pendencia.id,
            descricao: nome ? `Checklist concluído — ${nome} enviado para ${destinoTexto}` : 'Checklist concluído — enviado para conferência',
            ...autor,
            setorDeId: rodada.setorId,
            setorParaId: para,
            statusPara: StatusPendencia.ABERTA,
            comentario: parte.motivo,
          },
        });
      } else if (ativa.parte !== PartePendencia.GERAL && ativa.motivo === parte.motivo && ativa.status === StatusPendencia.ABERTA) {
        // esta parte não mudou e outra é que foi revisada: segue onde está (ex.: Comercial revendo o orçamento)
        continue;
      } else {
        // revisão (pedida pelo PCP ou arquivo novo): a mesma tramitação volta para o PCP conferir
        await tx.pendencia.update({
          where: { id: ativa.id },
          data: { status: StatusPendencia.ABERTA, setorAtualId: para, motivo: parte.motivo, parte: parte.parte, encerradaEm: null, ...aviso },
        });
        await tx.tramitacao.create({
          data: {
            pendenciaId: ativa.id,
            descricao: `Rodada ${rodada.numero} concluída — ${nome ? `${nome} ` : ''}enviada para ${destinoTexto}`,
            ...autor,
            setorDeId: rodada.setorId,
            setorParaId: para,
            statusDe: ativa.status,
            statusPara: StatusPendencia.ABERTA,
            comentario: parte.motivo,
          },
        });
      }
      avisos.push({
        setorId: para,
        checklistId: checklist.id,
        tipo: para === setorPcp ? 'CONFERENCIA_PCP' : 'PENDENCIA_RECEBIDA',
        mensagem: `${rotulo} pronto para conferência${nome ? ` (${nome})` : ''}${parte.motivo !== MOTIVO_SEM_PROBLEMA ? ` — ${parte.motivo}` : ''}`,
      });
    }

    // parte que não aparece mais na conferência (ex.: arquivo novo corrigiu): resolvida
    for (const sobra of restantes) {
      await tx.pendencia.update({ where: { id: sobra.id }, data: { status: StatusPendencia.RESOLVIDA, encerradaEm: new Date() } });
      await tx.tramitacao.create({
        data: {
          pendenciaId: sobra.id,
          descricao: `Resolvida na rodada ${rodada.numero} — o problema não aparece mais na conferência`,
          ...autor,
          setorDeId: rodada.setorId,
          statusDe: sobra.status,
          statusPara: StatusPendencia.RESOLVIDA,
        },
      });
    }
    await tx.checklist.update({ where: { id: checklist.id }, data: { status: StatusChecklist.COM_PENDENCIA } });
    return avisos;
  }

  /** Notifica os setores e avisa as telas abertas — sempre depois do commit. */
  async despachar(avisos: Aviso[], autorId: string) {
    for (const a of avisos) {
      await this.notifications.notifySetor(a.setorId, a.checklistId, a.tipo, a.mensagem, autorId);
    }
    for (const checklistId of new Set(avisos.map((a) => a.checklistId))) {
      if (checklistId) this.realtime.emitChecklistAtualizado(checklistId);
    }
  }

  private async buscar(id: string) {
    const pendencia = await this.prisma.pendencia.findUnique({
      where: { id },
      include: {
        checklist: { select: { id: true, numero: true, referencia: true, criadoPorId: true } },
        setorAtual: { select: { name: true, avisaCliente: true } },
      },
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
