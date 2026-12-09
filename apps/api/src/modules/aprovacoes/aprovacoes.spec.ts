import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { NivelAcessoSetor, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChecklistsService } from '../checklists/checklists.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { AlteracoesService } from '../alteracoes/alteracoes.service';
import { AprovacoesService } from './aprovacoes.service';
import { situacaoAprovacao } from './dominio/situacao';
import {
  cenarioFluxo,
  cleanDatabase,
  createUser,
  darAcesso,
  prisma,
} from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

describe('situacaoAprovacao', () => {
  it('sem registro, aprovado da versão atual, e REV nova depois da aprovação', () => {
    expect(situacaoAprovacao(null, 0)).toBe('SEM_APROVACAO');
    expect(situacaoAprovacao({ resultado: 'APROVADO', revisao: 1 }, 1)).toBe(
      'APROVADO',
    );
    expect(situacaoAprovacao({ resultado: 'REPROVADO', revisao: 0 }, 0)).toBe(
      'REPROVADO',
    );
    expect(situacaoAprovacao({ resultado: 'APROVADO', revisao: 0 }, 1)).toBe(
      'NOVA_REV',
    );
  });
});

describe('Aprovação do cliente — integração', () => {
  const db = prisma as unknown as PrismaService;
  const realtime = {
    emitNotification: jest.fn(),
    emitChecklistAtualizado: jest.fn(),
  } as unknown as RealtimeGateway;
  const auditLog = new AuditLogService(db);
  const acessos = new AcessosService(db, auditLog);
  const notifications = new NotificationsService(db, realtime);
  const pendencias = new PendenciasService(
    db,
    acessos,
    notifications,
    realtime,
    auditLog,
  );
  const checklists = new ChecklistsService(
    db,
    acessos,
    pendencias,
    auditLog,
    { send: jest.fn() } as unknown as MailService,
    realtime,
  );
  const alteracoes = new AlteracoesService(
    db,
    acessos,
    pendencias,
    auditLog,
    realtime,
  );
  const aprovacoes = new AprovacoesService(
    db,
    acessos,
    pendencias,
    auditLog,
    realtime,
  );

  let c: Awaited<ReturnType<typeof cenarioFluxo>>;
  let recepcao: AuthenticatedUser;
  let pre: AuthenticatedUser;
  let pcp: AuthenticatedUser;

  beforeEach(async () => {
    await cleanDatabase();
    c = await cenarioFluxo();
    recepcao = await createUser(Role.USUARIO, c.rec.id);
    pre = await createUser(Role.USUARIO, c.pre.id);
    pcp = await createUser(Role.USUARIO, c.pcp.id);
  });

  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  const respostas = (paginas: string) => [
    { itemId: c.itens.paginas.id, valor: paginas },
    { itemId: c.itens.sangria.id, valor: 'OK' },
    { itemId: c.itens.prova.id, valor: 'true' },
    { itemId: c.itens.obs.id, valor: '' },
  ];

  /** OP com problema de arquivo e de estrutura → duas pendências (arquivo na Recepção). */
  async function opSeparada() {
    await prisma.modelo.update({
      where: { id: c.modelo.id },
      data: { setorArquivoId: c.rec.id, setorEstruturaId: c.pcp.id },
    });
    const ck = await checklists.criar(
      {
        referencia: 'P50001',
        clientId: c.cliente.id,
        enderecoRede: '\\\\srv\\P50001',
      },
      recepcao,
    );
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(
      ck.id,
      { problemasArquivo: 'imagem baixa' },
      pre,
    );
    await checklists.concluir(ck.id, { respostas: respostas('PROBLEMA') }, pre);
    return ck;
  }
  const pendencia = (checklistId: string, parte: 'ARQUIVO' | 'ESTRUTURA') =>
    prisma.pendencia.findFirstOrThrow({ where: { checklistId, parte } });
  const statusOp = async (id: string) =>
    (await prisma.checklist.findUniqueOrThrow({ where: { id } })).status;

  it('registra com contato do cliente; aprovar encerra a pendência do arquivo (a da estrutura segue); OP aprova quando tudo acaba', async () => {
    const ck = await opSeparada();
    const contato = await prisma.clientContact.create({
      data: { clientId: c.cliente.id, name: 'Mario (arte)' },
    });
    const quando = new Date(Date.now() - 2 * 3600_000).toISOString();

    const r = await aprovacoes.registrar(
      ck.id,
      {
        resultado: 'APROVADO',
        meio: 'EMAIL',
        aprovadoEm: quando,
        aprovadorContatoId: contato.id,
      },
      recepcao,
    );
    expect(r).toMatchObject({
      aprovadorNome: 'Mario (arte)',
      revisao: 0,
      pendenciasEncerradas: 1,
    });
    expect(r.aprovadoEm.toISOString()).toBe(quando);
    expect(await pendencia(ck.id, 'ARQUIVO')).toMatchObject({
      status: 'RESOLVIDA',
    });
    expect(await pendencia(ck.id, 'ESTRUTURA')).toMatchObject({
      status: 'ABERTA',
    });
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');

    await pendencias.executar(
      (await pendencia(ck.id, 'ESTRUTURA')).id,
      c.acoes.aceitar.id,
      {},
      pcp,
    );
    expect(await statusOp(ck.id)).toBe('APROVADO');
    expect(await aprovacoes.listar(ck.id)).toMatchObject({
      estado: 'APROVADO',
      revisaoAtual: 0,
    });
  });

  it('validações: quem aprovou, ressalva/reprovação com observação, data no futuro, versão que não existe, contato de outro cliente', async () => {
    const ck = await opSeparada();
    const base = { resultado: 'APROVADO' as const, meio: 'WHATSAPP' as const };
    await expect(aprovacoes.registrar(ck.id, base, recepcao)).rejects.toThrow(
      /quem aprovou/,
    );
    await expect(
      aprovacoes.registrar(
        ck.id,
        { ...base, aprovadorNome: 'Ana', resultado: 'REPROVADO' },
        recepcao,
      ),
    ).rejects.toThrow(/mudar/);
    await expect(
      aprovacoes.registrar(
        ck.id,
        { ...base, aprovadorNome: 'Ana', resultado: 'APROVADO_RESSALVA' },
        recepcao,
      ),
    ).rejects.toThrow(/ressalva/);
    await expect(
      aprovacoes.registrar(
        ck.id,
        {
          ...base,
          aprovadorNome: 'Ana',
          aprovadoEm: new Date(Date.now() + 3600_000).toISOString(),
        },
        recepcao,
      ),
    ).rejects.toThrow(/futuro/);
    await expect(
      aprovacoes.registrar(
        ck.id,
        { ...base, aprovadorNome: 'Ana', revisao: 2 },
        recepcao,
      ),
    ).rejects.toThrow(BadRequestException);
    const outro = await prisma.client.create({
      data: { name: 'Outro', contacts: { create: { name: 'Zé' } } },
      include: { contacts: true },
    });
    await expect(
      aprovacoes.registrar(
        ck.id,
        { ...base, aprovadorContatoId: outro.contacts[0].id },
        recepcao,
      ),
    ).rejects.toThrow(/Contato/);

    // reprovado não encerra a pendência do arquivo
    await aprovacoes.registrar(
      ck.id,
      {
        ...base,
        aprovadorNome: 'Ana',
        resultado: 'REPROVADO',
        observacao: 'trocar foto da capa',
      },
      recepcao,
    );
    expect(await pendencia(ck.id, 'ARQUIVO')).toMatchObject({
      status: 'ABERTA',
    });
    expect((await aprovacoes.listar(ck.id)).estado).toBe('REPROVADO');
  });

  it('quem só visualiza não registra; desfazer só quem registrou ou gestão, com motivo, e fica no histórico', async () => {
    const ck = await opSeparada();
    const visitante = await createUser(Role.USUARIO, null);
    await darAcesso(visitante.id, c.rec.id, NivelAcessoSetor.VISUALIZAR);
    await expect(
      aprovacoes.registrar(
        ck.id,
        { resultado: 'APROVADO', meio: 'TELEFONE', aprovadorNome: 'Ana' },
        visitante,
      ),
    ).rejects.toThrow(ForbiddenException);

    const r = await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'TELEFONE', aprovadorNome: 'Ana' },
      recepcao,
    );
    await expect(
      aprovacoes.desfazer(ck.id, r.id, { motivo: 'errei a OP' }, pcp),
    ).rejects.toThrow(ForbiddenException);
    await aprovacoes.desfazer(ck.id, r.id, { motivo: 'errei a OP' }, recepcao);
    await expect(
      aprovacoes.desfazer(ck.id, r.id, { motivo: 'de novo' }, recepcao),
    ).rejects.toThrow(/já foi desfeito/);
    const lista = await aprovacoes.listar(ck.id);
    expect(lista.estado).toBe('SEM_APROVACAO');
    expect(lista.aprovacoes[0]).toMatchObject({
      motivoDesfeita: 'errei a OP',
      desfeitaPorNome: recepcao.name,
    });
  });

  it('só registra quem executa num setor liberado em Configurações › Setores (ou a gestão)', async () => {
    const ck = await opSeparada();
    const dados = {
      resultado: 'APROVADO' as const,
      meio: 'TELEFONE' as const,
      aprovadorNome: 'Ana',
    };
    // PCP não está liberado
    expect((await aprovacoes.listar(ck.id, pcp)).podeRegistrar).toBe(false);
    await expect(aprovacoes.registrar(ck.id, dados, pcp)).rejects.toThrow(
      /registra a aprovação/,
    );
    expect((await aprovacoes.listar(ck.id, pre)).podeRegistrar).toBe(true);
    // liberou o PCP no painel → passa a poder
    await prisma.sector.update({
      where: { id: c.pcp.id },
      data: { registraAprovacao: true },
    });
    expect((await aprovacoes.listar(ck.id, pcp)).podeRegistrar).toBe(true);
    // gestor sempre pode
    const gestor = await createUser(Role.GESTOR, null);
    await prisma.sector.updateMany({ data: { registraAprovacao: false } });
    await expect(
      aprovacoes.registrar(ck.id, dados, gestor),
    ).resolves.toMatchObject({ aprovadorNome: 'Ana' });
    await expect(aprovacoes.registrar(ck.id, dados, recepcao)).rejects.toThrow(
      /Nenhum setor/,
    );
  });

  it('P26767: OP aprovada, REV concluída → card do arquivo volta para a Recepção; aprovar a REV fecha e a OP volta a aprovada', async () => {
    const ck = await opSeparada();
    await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'INSITE', aprovadorNome: 'Ana' },
      recepcao,
    );
    await pendencias.executar(
      (await pendencia(ck.id, 'ESTRUTURA')).id,
      c.acoes.aceitar.id,
      {},
      pcp,
    );
    expect(await statusOp(ck.id)).toBe('APROVADO');

    const rev = await alteracoes.registrar(
      {
        checklistId: ck.id,
        canal: 'EMAIL',
        itens: [{ paginas: '5', descricao: 'trocar foto' }],
      },
      recepcao,
    );
    // só registrar a REV não mexe no quadro (a pré ainda vai fazer)
    expect(await statusOp(ck.id)).toBe('APROVADO');
    await alteracoes.assumir(rev.id, pre);
    await alteracoes.concluir(
      rev.id,
      {
        itens: rev.itens.map((i) => ({ id: i.id, feito: true })),
        resultado: 'foto trocada',
      },
      pre,
    );
    const arquivo = await pendencia(ck.id, 'ARQUIVO');
    expect(arquivo).toMatchObject({
      status: 'ABERTA',
      setorAtualId: c.rec.id,
      motivo: 'REV1 concluída — enviar ao cliente para aprovação',
      encerradaEm: null,
    });
    expect(arquivo.avisarClienteDesde).toBeInstanceOf(Date);
    expect(await pendencia(ck.id, 'ESTRUTURA')).toMatchObject({
      status: 'RESOLVIDA',
    });
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');

    await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'EMAIL', aprovadorNome: 'Ana' },
      recepcao,
    );
    expect(await pendencia(ck.id, 'ARQUIVO')).toMatchObject({
      status: 'RESOLVIDA',
    });
    expect(await statusOp(ck.id)).toBe('APROVADO');
  });

  it('REV nova depois de aprovado pede nova aprovação; aprovar a REV volta a "aprovado"', async () => {
    const ck = await opSeparada();
    await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'INSITE', aprovadorNome: 'Ana' },
      recepcao,
    );
    await alteracoes.registrar(
      {
        checklistId: ck.id,
        canal: 'EMAIL',
        itens: [{ paginas: '5', descricao: 'trocar foto' }],
      },
      recepcao,
    );
    expect(await aprovacoes.listar(ck.id)).toMatchObject({
      estado: 'NOVA_REV',
      revisaoAtual: 1,
    });
    const r = await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'INSITE', aprovadorNome: 'Ana' },
      recepcao,
    );
    expect(r.revisao).toBe(1);
    expect((await aprovacoes.listar(ck.id)).estado).toBe('APROVADO');
  });
});
