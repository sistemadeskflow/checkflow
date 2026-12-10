import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MasterDataCategory,
  Prisma,
  Role,
  StatusChecklist,
  TipoElemento,
} from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService, ACESSO_TOTAL } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { STATUS_ATIVOS } from '../pendencias/dominio/efeitos';
import { SITUACAO_APROVACAO } from './situacao-aprovacao';
import { SERVICOS_FEITOS } from './servicos-realizados.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { abrirRodada } from './dominio/rodadas';
import { avaliar } from './dominio/avaliacao';
import {
  diferencasFicha,
  mudancasFicha,
  textoResposta,
  type Mudanca,
} from './dominio/ficha-diff';
import { montarPastaTrabalho } from './dominio/pasta-trabalho';
import { resolverPastaReal } from './dominio/pasta-real';
import {
  ConcluirRodadaDto,
  CorrigirChecklistDto,
  CreateChecklistDto,
  NotifyClientDto,
} from './dto/checklist.dto';
import { UpsertFichaDto } from './dto/ficha.dto';

const SETOR = { select: { id: true, name: true } } as const;
const PESSOA = { select: { id: true, name: true } } as const;

const FICHA = { include: { elements: { orderBy: { order: 'asc' as const } } } };
const CONTATOS = {
  contacts: {
    orderBy: [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }],
  },
};

const INCLUDE_LISTA = {
  client: { select: { id: true, name: true } },
  versao: {
    select: { numero: true, modelo: { select: { id: true, nome: true } } },
  },
  rodadas: {
    orderBy: { numero: 'desc' },
    take: 1,
    select: {
      numero: true,
      concluidaEm: true,
      setor: SETOR,
      responsavel: PESSOA,
    },
  },
  pendencias: {
    where: { status: { in: ['ABERTA', 'EM_REVISAO', 'AGUARDANDO_ARQUIVO'] } },
    select: { id: true, status: true, setorAtual: SETOR },
  },
  ...SITUACAO_APROVACAO,
  ...SERVICOS_FEITOS,
} satisfies Prisma.ChecklistInclude;

/** Divergências orçado × ficha: sem vazias nem repetidas. */
const limparDivergencias = (lista: string[] = []) => [
  ...new Set(lista.map((d) => d.trim()).filter(Boolean)),
];

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acessos: AcessosService,
    private readonly pendencias: PendenciasService,
    private readonly auditLog: AuditLogService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeGateway,
  ) {}

  listar(filtro: { status?: StatusChecklist; q?: string }) {
    const q = filtro.q?.trim();
    return this.prisma.checklist.findMany({
      where: {
        status: filtro.status,
        OR: q
          ? [
              { referencia: { contains: q, mode: 'insensitive' } },
              { client: { name: { contains: q, mode: 'insensitive' } } },
              { enderecoRede: { contains: q, mode: 'insensitive' } },
              { orcamentoNumero: { contains: q, mode: 'insensitive' } },
            ]
          : undefined,
      },
      orderBy: { numero: 'desc' },
      take: 200,
      include: INCLUDE_LISTA,
    });
  }

  /** Fila de preenchimento: rodadas abertas nos setores em que o usuário executa — as livres
   * (qualquer operador disponível assume) e as já assumidas (mostra quem está fazendo). */
  async fila(user: AuthenticatedUser) {
    const setores = await this.acessos.setoresExecutaveis(user);
    return this.prisma.rodada.findMany({
      where: { concluidaEm: null, setorId: { in: setores } },
      orderBy: { iniciadaEm: 'asc' },
      include: {
        setor: SETOR,
        responsavel: PESSOA,
        checklist: { include: INCLUDE_LISTA },
      },
    });
  }

  async detalhe(id: string, user: AuthenticatedUser) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id },
      include: {
        client: { include: CONTATOS },
        criadoPor: PESSOA,
        versao: {
          include: {
            modelo: {
              include: {
                setorPreenchimento: SETOR,
                setorPendencia: SETOR,
                setorArquivo: SETOR,
                setorEstrutura: SETOR,
              },
            },
            itens: { orderBy: { ordem: 'asc' } },
          },
        },
        ficha: FICHA,
        rodadas: {
          orderBy: { numero: 'asc' },
          include: {
            setor: SETOR,
            concluidaPor: PESSOA,
            responsavel: PESSOA,
            respostas: true,
          },
        },
        correcoes: { orderBy: { criadaEm: 'desc' } },
        servicosRealizados: { orderBy: { feitoEm: 'asc' } },
        pendencias: {
          orderBy: { abertaEm: 'asc' },
          include: {
            setorAtual: SETOR,
            tramitacoes: {
              orderBy: { criadaEm: 'asc' },
              include: { setorDe: SETOR, setorPara: SETOR },
            },
            recados: {
              orderBy: { criadoEm: 'asc' },
              include: { setorDe: SETOR, setorPara: SETOR },
            },
          },
        },
      },
    });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    const aberta = checklist.rodadas.find((r) => !r.concluidaEm);
    const podePreencher =
      !!aberta &&
      (await this.acessos.nivel(user, aberta.setorId)) === 'EXECUTAR';
    // mesmas regras de `corrigir`
    const ultima = checklist.rodadas[checklist.rodadas.length - 1];
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    const podeCorrigir =
      !aberta &&
      !!ultima &&
      checklist.status !== StatusChecklist.CANCELADO &&
      (gestao ||
        (await this.acessos.nivel(user, ultima.setorId)) === 'EXECUTAR');
    return { ...checklist, podePreencher, podeCorrigir };
  }

  /** Recepção: abre o checklist da OP e coloca a 1ª rodada na fila do setor que preenche. */
  async criar(dto: CreateChecklistDto, user: AuthenticatedUser) {
    const referencia = dto.referencia.trim();
    const modelo = await this.escolherModelo(dto.modeloId);
    const cliente = await this.prisma.client.findUnique({
      where: { id: dto.clientId },
    });
    if (!cliente || !cliente.active)
      throw new BadRequestException('Cliente inexistente ou desativado');
    const existente = await this.prisma.checklist.findFirst({
      where: {
        referencia: { equals: referencia, mode: 'insensitive' },
        status: { not: StatusChecklist.CANCELADO },
      },
    });
    if (existente)
      throw new ConflictException(
        `Já existe checklist para a OP ${existente.referencia} (#${existente.numero})`,
      );
    const servicosIds = await this.validarServicos(dto.servicosIds);
    // em branco: pasta-base de Configurações › Geral + nº da OP. Endereço montado pela pasta-base
    // (em branco ou igual ao que a tela sugeriu) vira a pasta real: Jobs\P26657 → Jobs\P26657_CATALOGO INPOL
    const settings = await this.prisma.appSettings.findUnique({
      where: { id: 1 },
      select: { pastaTrabalhos: true },
    });
    const montado = montarPastaTrabalho(settings?.pastaTrabalhos, referencia);
    let enderecoRede = dto.enderecoRede?.trim() || montado;
    if (montado && enderecoRede.toLowerCase() === montado.toLowerCase())
      enderecoRede = await resolverPastaReal(montado);
    if (enderecoRede.length < 3) {
      throw new BadRequestException(
        'Informe o endereço de rede — ou cadastre a pasta-base dos trabalhos em Configurações › Geral',
      );
    }

    const checklist = await this.prisma.$transaction(async (tx) => {
      const criado = await tx.checklist.create({
        data: {
          versaoId: modelo.versoes[0].id,
          referencia,
          clientId: cliente.id,
          enderecoRede,
          descricao: dto.descricao?.trim() || null,
          servicosIds,
          criadoPorId: user.id,
        },
      });
      await abrirRodada(tx, criado.id, modelo.setorPreenchimentoId, 'Recepção');
      return criado;
    });

    await this.pendencias.despachar(
      [
        {
          setorId: modelo.setorPreenchimentoId,
          checklistId: checklist.id,
          tipo: 'CHECKLIST_NA_FILA',
          mensagem: `OP ${referencia} (${cliente.name}) entrou na fila de checklist`,
        },
      ],
      user.id,
    );
    await this.auditLog.log({
      actor: user,
      action: 'CHECKLIST_CREATED',
      entityType: 'Checklist',
      entityId: checklist.id,
      entitySnapshot: {
        code: referencia,
        name: cliente.name,
        numero: checklist.numero,
      },
    });
    return checklist;
  }

  /** Operador disponível pega o checklist da fila — ninguém mais preenche enquanto for dele. */
  async assumir(id: string, user: AuthenticatedUser) {
    const rodada = await this.rodadaAberta(id);
    await this.acessos.exigir(user, rodada.setorId);
    const { count } = await this.prisma.rodada.updateMany({
      where: {
        id: rodada.id,
        OR: [{ responsavelId: null }, { responsavelId: user.id }],
      },
      data: { responsavelId: user.id, assumidaEm: new Date() },
    });
    if (count === 0) {
      throw new ConflictException(
        `Este checklist já foi assumido por ${rodada.responsavel?.name ?? 'outra pessoa'}`,
      );
    }
    this.realtime.emitChecklistAtualizado(id);
    return { success: true };
  }

  /** Devolve à fila. Só quem assumiu, ou Admin/Gestor (ex. operador saiu do turno). */
  async liberar(id: string, user: AuthenticatedUser) {
    const rodada = await this.rodadaAberta(id);
    if (
      rodada.responsavelId &&
      rodada.responsavelId !== user.id &&
      !ACESSO_TOTAL.includes(user.role)
    ) {
      throw new ForbiddenException(
        'Só quem assumiu (ou um gestor) pode devolver à fila',
      );
    }
    await this.prisma.rodada.update({
      where: { id: rodada.id },
      data: { responsavelId: null, assumidaEm: null },
    });
    this.realtime.emitChecklistAtualizado(id);
    return { success: true };
  }

  /** Conclui o preenchimento: todo item OK/Problema/N-A precisa estar conferido; "Problema"
   * abre (ou mantém) a pendência para o setor definido no modelo. */
  async concluir(id: string, dto: ConcluirRodadaDto, user: AuthenticatedUser) {
    const rodada = await this.rodadaAberta(id);
    await this.acessos.exigir(user, rodada.setorId);
    if (
      rodada.responsavelId &&
      rodada.responsavelId !== user.id &&
      user.role !== Role.ADMIN
    ) {
      throw new ConflictException(
        `Este checklist está com ${rodada.responsavel?.name ?? 'outra pessoa'}`,
      );
    }

    const avisos = await this.prisma.$transaction(async (tx) => {
      const ficha = await tx.fichaTecnica.findUnique({
        where: { checklistId: id },
        ...FICHA,
      });
      const atual = await tx.rodada.findUniqueOrThrow({
        where: { id: rodada.id },
        include: { respostas: { include: { item: true } } },
      });
      const recebido = new Map(dto.respostas.map((r) => [r.itemId, r.valor]));
      if (
        [...recebido.keys()].some(
          (itemId) => !atual.respostas.some((r) => r.itemId === itemId),
        )
      ) {
        throw new BadRequestException(
          'Resposta para item que não pertence a este checklist',
        );
      }

      const faltando: string[] = [];
      for (const r of atual.respostas.sort(
        (a, b) => a.item.ordem - b.item.ordem,
      )) {
        const valor = recebido.get(r.itemId) ?? r.valor;
        const { conferido, problema } = avaliar(r.item.tipo, valor);
        if (!conferido) faltando.push(r.item.rotulo);
        await tx.resposta.update({
          where: { id: r.id },
          data: { valor, problema, aceito: false },
        });
      }
      if (faltando.length)
        throw new BadRequestException(
          `Confira todos os itens antes de concluir: ${faltando.join(', ')}`,
        );

      const { count } = await tx.rodada.updateMany({
        where: { id: rodada.id, concluidaEm: null },
        data: {
          concluidaEm: new Date(),
          concluidaPorId: user.id,
          responsavelId: rodada.responsavelId ?? user.id,
          fichaSnapshot: ficha
            ? (ficha as unknown as Prisma.InputJsonValue)
            : undefined,
          divergenciasOrcado: limparDivergencias(dto.divergenciasOrcado),
        },
      });
      if (count === 0)
        throw new ConflictException(
          'Este checklist acabou de ser concluído por outra pessoa — recarregue a tela',
        );
      return this.pendencias.aposConcluirRodada(
        tx,
        rodada.id,
        user,
        ficha?.problemasArquivo?.trim() || undefined,
        {
          ARQUIVO: dto.destinoArquivoId,
          ESTRUTURA: dto.destinoEstruturaId,
        },
      );
    });

    await this.pendencias.despachar(avisos, user.id);
    this.realtime.emitChecklistAtualizado(id);
    this.realtime.emitChecklistAtualizado(id);
    await this.auditLog.log({
      actor: user,
      action: 'RODADA_CONCLUIDA',
      entityType: 'Checklist',
      entityId: id,
      entitySnapshot: {
        code: rodada.checklist.referencia,
        name: `Rodada ${rodada.numero}`,
      },
    });
    return this.detalhe(id, user);
  }

  /** Aviso ao cliente (igual ao Deskflow): EMAIL envia pelo SMTP configurado; WHATSAPP só
   * registra — o envio foi pelo link wa.me no navegador de quem avisou. */
  async notificarCliente(
    id: string,
    dto: NotifyClientDto,
    user: AuthenticatedUser,
  ) {
    await this.acessos.exigirPermissao(user, 'avisaCliente');
    const checklist = await this.prisma.checklist.findUnique({
      where: { id },
      include: { client: { include: CONTATOS } },
    });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    const contatos = checklist.client.contacts;
    const contato = dto.contactId
      ? contatos.find((c) => c.id === dto.contactId)
      : (contatos.find((c) => c.isPrimary) ?? contatos[0]);
    if (!contato) throw new BadRequestException('Contato não encontrado');

    if (dto.channel === 'EMAIL') {
      if (!contato.email)
        throw new BadRequestException('Este contato não tem e-mail cadastrado');
      await this.mail.send({
        to: contato.email,
        subject: dto.subject?.trim() || `OP ${checklist.referencia}`,
        text: dto.message,
      });
    } else if (!contato.phone) {
      throw new BadRequestException('Este contato não tem telefone cadastrado');
    }

    await this.prisma.checklist.update({
      where: { id },
      data: { lastNotifiedAt: new Date(), lastNotifiedChannel: dto.channel },
    });
    await this.auditLog.log({
      actor: user,
      action:
        dto.channel === 'EMAIL'
          ? 'CLIENT_NOTIFIED_EMAIL'
          : 'CLIENT_NOTIFIED_WHATSAPP',
      entityType: 'Checklist',
      entityId: id,
      entitySnapshot: {
        code: checklist.referencia,
        name: checklist.client.name,
        contact: contato.name,
        to: dto.channel === 'EMAIL' ? contato.email : contato.phone,
        message: dto.message,
      },
    });
    this.realtime.emitChecklistAtualizado(id);
    return { success: true };
  }

  /** Histórico de avisos ao cliente deste checklist (vem da auditoria). */
  avisosEnviados(id: string) {
    return this.prisma.auditLog.findMany({
      where: {
        entityType: 'Checklist',
        entityId: id,
        action: { in: ['CLIENT_NOTIFIED_EMAIL', 'CLIENT_NOTIFIED_WHATSAPP'] },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Ficha técnica da OP (null se ainda não preenchida). */
  ficha(id: string) {
    return this.prisma.fichaTecnica.findUnique({
      where: { checklistId: id },
      ...FICHA,
    });
  }

  /** Salva a ficha (igual ao Deskflow: campos + lista de elementos substituída inteira). Só
   * durante o preenchimento, por quem executa no setor e não colide com quem assumiu. */
  async salvarFicha(id: string, dto: UpsertFichaDto, user: AuthenticatedUser) {
    const rodada = await this.rodadaAberta(id);
    await this.acessos.exigir(user, rodada.setorId);
    if (
      rodada.responsavelId &&
      rodada.responsavelId !== user.id &&
      user.role !== Role.ADMIN
    ) {
      throw new ConflictException(
        `Este checklist está com ${rodada.responsavel?.name ?? 'outra pessoa'}`,
      );
    }
    const ficha = await this.prisma.$transaction((tx) => this.gravarFicha(tx, id, dto));
    this.realtime.emitChecklistAtualizado(id);
    return ficha;
  }

  private async gravarFicha(
    tx: Prisma.TransactionClient,
    id: string,
    dto: UpsertFichaDto,
  ) {
    const { elements, ...campos } = dto;
    const salva = await tx.fichaTecnica.upsert({
      where: { checklistId: id },
      create: { checklistId: id, ...campos },
      update: campos,
    });
    if (elements) {
      await tx.elementoFicha.deleteMany({ where: { fichaId: salva.id } });
      await tx.elementoFicha.createMany({
        data: elements.map((el, index) => ({
          fichaId: salva.id,
          nome: el.nome,
          tipo: el.tipo ?? TipoElemento.FOLHA,
          order: index,
          larguraMm: el.larguraMm,
          alturaMm: el.alturaMm,
          abertoLarguraMm: el.abertoLarguraMm,
          abertoAlturaMm: el.abertoAlturaMm,
          sangriaMm: el.sangriaMm,
          paginas: el.paginas,
          coresFrenteIds: el.coresFrenteIds ?? [],
          coresVersoIds: el.coresVersoIds ?? [],
          observacao: el.observacao,
        })),
      });
    }
    return tx.fichaTecnica.findUniqueOrThrow({
      where: { checklistId: id },
      ...FICHA,
    });
  }

  /**
   * Corrige um checklist já concluído (preenchido errado): regrava a ficha e as respostas da
   * última rodada concluída, sem mexer no fluxo — a OP continua onde está. O motivo e o que
   * mudou ficam na linha do tempo da conferência e na auditoria.
   */
  async corrigir(
    id: string,
    dto: CorrigirChecklistDto,
    user: AuthenticatedUser,
  ) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id },
      include: {
        rodadas: {
          orderBy: { numero: 'desc' },
          include: { respostas: { include: { item: true } } },
        },
        pendencias: { orderBy: { abertaEm: 'desc' } },
        ficha: FICHA,
      },
    });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    if (checklist.status === StatusChecklist.CANCELADO)
      throw new BadRequestException('OP cancelada não pode ser corrigida');
    if (checklist.rodadas.some((r) => !r.concluidaEm)) {
      throw new ConflictException(
        'Há uma rodada em aberto — corrija pelo preenchimento',
      );
    }
    const rodada = checklist.rodadas[0];
    if (!rodada)
      throw new BadRequestException('Checklist ainda não foi preenchido');
    // operador do setor que preencheu corrige (inclusive OP aprovada); o histórico guarda o que havia antes
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    if (!gestao) await this.acessos.exigir(user, rodada.setorId);

    const recebido = new Map(dto.respostas.map((r) => [r.itemId, r.valor]));
    if (
      [...recebido.keys()].some(
        (itemId) => !rodada.respostas.some((r) => r.itemId === itemId),
      )
    ) {
      throw new BadRequestException(
        'Resposta para item que não pertence a este checklist',
      );
    }

    const alteracoes: string[] = [];
    const mudancas: Mudanca[] = [];
    await this.prisma.$transaction(async (tx) => {
      const faltando: string[] = [];
      for (const r of [...rodada.respostas].sort(
        (a, b) => a.item.ordem - b.item.ordem,
      )) {
        const valor = recebido.get(r.itemId) ?? r.valor;
        const { conferido, problema } = avaliar(r.item.tipo, valor);
        if (!conferido) faltando.push(r.item.rotulo);
        if (valor === r.valor) continue;
        alteracoes.push(r.item.rotulo);
        mudancas.push({
          campo: `Conferência — ${r.item.rotulo}`,
          de: textoResposta(r.valor),
          para: textoResposta(valor),
        });
        // a resposta mudou: o "aceito" de uma divergência antiga não vale mais
        await tx.resposta.update({
          where: { id: r.id },
          data: { valor, problema, aceito: false },
        });
      }
      if (faltando.length)
        throw new BadRequestException(
          `Confira todos os itens: ${faltando.join(', ')}`,
        );

      const antes = checklist.ficha;
      const ficha = await this.gravarFicha(tx, id, dto.ficha);
      alteracoes.unshift(...diferencasFicha(antes, ficha));
      const divergencias = dto.divergenciasOrcado
        ? limparDivergencias(dto.divergenciasOrcado)
        : rodada.divergenciasOrcado;
      if (divergencias.join('|') !== rodada.divergenciasOrcado.join('|')) {
        alteracoes.push('Divergências do orçado');
        mudancas.push({
          campo: 'Divergências do orçado',
          de: rodada.divergenciasOrcado.join('; ') || '—',
          para: divergencias.join('; ') || '—',
        });
      }
      if (!alteracoes.length)
        throw new BadRequestException('Nada foi alterado');
      const nome = await this.nomesBancoMestre(tx, antes, ficha);
      await tx.correcaoChecklist.create({
        data: {
          checklistId: id,
          rodadaNumero: rodada.numero,
          autorId: user.id,
          autorNome: user.name,
          motivo: dto.motivo.trim(),
          mudancas: [
            ...mudancasFicha(antes, ficha, nome),
            ...mudancas,
          ] as unknown as Prisma.InputJsonValue,
          fichaAntes: antes
            ? (antes as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          respostasAntes: rodada.respostas.map((r) => ({
            itemId: r.itemId,
            rotulo: r.item.rotulo,
            valor: r.valor,
          })),
        },
      });

      await tx.rodada.update({
        where: { id: rodada.id },
        data: {
          fichaSnapshot: ficha as unknown as Prisma.InputJsonValue,
          // sem a lista (tela antiga), mantém o que a conclusão registrou
          ...(dto.divergenciasOrcado
            ? { divergenciasOrcado: limparDivergencias(dto.divergenciasOrcado) }
            : {}),
        },
      });
      await this.pendencias.aposCorrigir(
        tx,
        id,
        rodada.id,
        ficha.problemasArquivo?.trim() || undefined,
      );
      // separada em arquivo e estrutura: a correção aparece nas duas linhas do tempo
      const ativas = checklist.pendencias.filter((p) =>
        STATUS_ATIVOS.includes(p.status),
      );
      for (const pendencia of ativas.length
        ? ativas
        : checklist.pendencias.slice(0, 1)) {
        await tx.tramitacao.create({
          data: {
            pendenciaId: pendencia.id,
            descricao: `Checklist corrigido (rodada ${rodada.numero})`,
            autorId: user.id,
            autorNome: user.name,
            setorDeId: user.sectorId,
            statusDe: pendencia.status,
            statusPara: pendencia.status,
            comentario: dto.motivo.trim(),
            dados: { alterado: alteracoes.join(', ') },
          },
        });
      }
    });

    await this.auditLog.log({
      actor: user,
      action: 'CHECKLIST_CORRIGIDO',
      entityType: 'Checklist',
      entityId: id,
      entitySnapshot: {
        code: checklist.referencia,
        name: `Rodada ${rodada.numero}`,
        motivo: dto.motivo.trim(),
        alterado: alteracoes,
      },
    });
    this.realtime.emitChecklistAtualizado(id);
    return this.detalhe(id, user);
  }

  /** Ids do Banco Mestre usados nas duas versões da ficha → nome (para o histórico ler em palavras). */
  private async nomesBancoMestre(
    tx: Prisma.TransactionClient,
    ...fichas: (object | null)[]
  ) {
    const ids = new Set<string>();
    const juntar = (reg: object) => {
      for (const [chave, v] of Object.entries(reg)) {
        if (
          !/Ids?$/.test(chave) ||
          chave === 'checklistId' ||
          chave === 'fichaId'
        )
          continue;
        for (const id of Array.isArray(v) ? v : [v])
          if (typeof id === 'string' && id) ids.add(id);
      }
    };
    for (const f of fichas) {
      if (!f) continue;
      juntar(f);
      for (const el of (f as { elements?: object[] }).elements ?? [])
        juntar(el);
    }
    const itens = ids.size
      ? await tx.masterDataItem.findMany({
          where: { id: { in: [...ids] } },
          select: { id: true, name: true },
        })
      : [];
    const mapa = new Map(itens.map((i) => [i.id, i.name]));
    return (id: string) => mapa.get(id) ?? id;
  }

  /**
   * Quem está usando a OP agora: com a tela aberta, com a rodada assumida ou executando uma REV.
   * `setores` = onde ela tem pendência ativa ou está na fila (só informação, não impede).
   */
  async emUso(id: string, user: Pick<AuthenticatedUser, 'id'>) {
    const c = await this.prisma.checklist.findUnique({
      where: { id },
      select: {
        rodadas: { where: { concluidaEm: null }, select: { setor: SETOR, responsavel: PESSOA } },
        pendencias: { where: { status: { in: STATUS_ATIVOS } }, select: { setorAtual: SETOR } },
        alteracoes: { where: { status: 'EM_EXECUCAO' }, select: { numero: true, responsavel: PESSOA } },
      },
    });
    if (!c) throw new NotFoundException('Checklist não encontrado');
    const pessoas = (await this.realtime.quemEstaNaOp(id))
      .filter((p) => p.userId !== user.id)
      .map(({ nome, setor, preenchendo }) => ({ nome, setor, preenchendo }));
    const trabalhos = [
      ...c.rodadas
        .filter((r) => r.responsavel && r.responsavel.id !== user.id)
        .map((r) => `${r.responsavel!.name} está com o checklist (${r.setor.name})`),
      ...c.alteracoes
        .filter((a) => a.responsavel && a.responsavel.id !== user.id)
        .map((a) => `${a.responsavel!.name} está executando a REV${a.numero}`),
    ];
    const setores = new Map([...c.rodadas.map((r) => r.setor), ...c.pendencias.map((p) => p.setorAtual)].map((x) => [x.id, x]));
    return { emUso: pessoas.length > 0 || trabalhos.length > 0, pessoas, trabalhos, setores: [...setores.values()] };
  }

  /** Exclui a OP com todo o histórico. Só Admin/Gestor (controller). Em uso por outra pessoa: exige `confirmado`. */
  async excluir(id: string, user: AuthenticatedUser, confirmado = false) {
    const uso = await this.emUso(id, user);
    if (uso.emUso && !confirmado) {
      const quem = [
        ...uso.trabalhos,
        ...uso.pessoas.map((p) => `${p.nome} está com a OP aberta${p.preenchendo ? ', preenchendo' : ''}`),
      ];
      throw new ConflictException(`OP em uso: ${quem.join('; ')}. Confirme para excluir mesmo assim.`);
    }
    // junto na transação: nunca some uma OP sem ficar registrado quem apagou
    const checklist = await this.prisma.$transaction(async (tx) => {
      const c = await tx.checklist.findUnique({
        where: { id },
        include: { client: { select: { name: true } } },
      });
      if (!c) throw new NotFoundException('Checklist não encontrado');
      const { count } = await tx.checklist.deleteMany({ where: { id } });
      if (!count) throw new NotFoundException('Checklist não encontrado');
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          actorName: user.name,
          action: 'CHECKLIST_DELETED',
          entityType: 'Checklist',
          entityId: id,
          entitySnapshot: {
            code: c.referencia,
            name: c.client.name,
            status: c.status,
            numero: c.numero,
          },
        },
      });
      return c;
    });
    this.realtime.emitChecklistExcluido(id, checklist.referencia, user.name);
    this.realtime.emitChecklistAtualizado(id);
    await this.pendencias.despachar(
      uso.setores.map((s) => ({
        setorId: s.id,
        checklistId: null,
        tipo: 'OP_EXCLUIDA',
        mensagem: `OP ${checklist.referencia} (${checklist.client.name}) foi excluída por ${user.name}`,
      })),
      user.id,
    );
    return { success: true };
  }

  /** Muda o "o que realizar" da OP: quem abriu na recepção, Admin ou Gestor. */
  async alterarServicos(
    id: string,
    servicosIdsRecebidos: string[],
    user: AuthenticatedUser,
  ) {
    const checklist = await this.prisma.checklist.findUnique({
      where: { id },
      select: { referencia: true, criadoPorId: true, servicosIds: true },
    });
    if (!checklist) throw new NotFoundException('Checklist não encontrado');
    const gestao = user.role === Role.ADMIN || user.role === Role.GESTOR;
    if (!gestao && checklist.criadoPorId !== user.id)
      throw new ForbiddenException(
        'Só quem abriu a OP, Admin ou Gestor muda o que realizar',
      );
    const servicosIds = await this.validarServicos(servicosIdsRecebidos);
    await this.prisma.checklist.update({
      where: { id },
      data: { servicosIds },
    });
    await this.auditLog.log({
      actor: user,
      action: 'SERVICOS_ALTERADOS',
      entityType: 'Checklist',
      entityId: id,
      entitySnapshot: {
        code: checklist.referencia,
        antes: checklist.servicosIds,
        depois: servicosIds,
      },
    });
    this.realtime.emitChecklistAtualizado(id);
    return this.detalhe(id, user);
  }

  /** Só itens do Banco Mestre da categoria SERVICO; repetidos saem. */
  private async validarServicos(ids: string[] = []) {
    const unicos = [...new Set(ids)];
    if (!unicos.length) return [];
    const achados = await this.prisma.masterDataItem.count({
      where: { id: { in: unicos }, category: MasterDataCategory.SERVICO },
    });
    if (achados !== unicos.length)
      throw new BadRequestException(
        'Opção de "o que realizar" inexistente — atualize a tela',
      );
    return unicos;
  }

  private async escolherModelo(modeloId?: string) {
    const include = {
      versoes: { orderBy: { numero: 'desc' as const }, take: 1 },
    };
    if (modeloId) {
      const modelo = await this.prisma.modelo.findUnique({
        where: { id: modeloId },
        include,
      });
      if (!modelo || !modelo.ativo)
        throw new BadRequestException(
          'Modelo de checklist inexistente ou desativado',
        );
      return modelo;
    }
    const ativos = await this.prisma.modelo.findMany({
      where: { ativo: true },
      include,
      take: 2,
    });
    if (ativos.length !== 1) {
      throw new BadRequestException(
        ativos.length
          ? 'Escolha o modelo de checklist'
          : 'Cadastre um checklist em Configurações › Checklists',
      );
    }
    return ativos[0];
  }

  private async rodadaAberta(checklistId: string) {
    const rodada = await this.prisma.rodada.findFirst({
      where: { checklistId, concluidaEm: null },
      include: {
        checklist: { select: { referencia: true } },
        responsavel: PESSOA,
      },
    });
    if (!rodada)
      throw new BadRequestException(
        'Este checklist não está aguardando preenchimento',
      );
    return rodada;
  }
}
