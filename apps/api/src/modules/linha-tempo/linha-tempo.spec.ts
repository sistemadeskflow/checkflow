import { Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChecklistsService } from '../checklists/checklists.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { AprovacoesService } from '../aprovacoes/aprovacoes.service';
import { LinhaTempoService } from './linha-tempo.service';
import { montarLinhaTempo } from './dominio/linha-tempo';
import {
  cenarioFluxo,
  cleanDatabase,
  createUser,
  prisma,
} from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const h = (horas: number) =>
  new Date(Date.UTC(2026, 0, 1, 8) + horas * 3600_000);

describe('montarLinhaTempo', () => {
  it('etapas com duração (fila, preenchimento, pendência por setor) e soma por setor', () => {
    const l = montarLinhaTempo(
      {
        op: { criadoEm: h(0), criadoPor: 'Ana', encerrada: false },
        rodadas: [
          {
            numero: 1,
            setor: 'Pré',
            motivo: null,
            iniciadaEm: h(0),
            assumidaEm: h(1),
            responsavel: 'Beto',
            concluidaEm: h(3),
            concluidaPor: 'Beto',
          },
        ],
        pendencias: [
          {
            parte: 'ARQUIVO',
            motivo: 'imagem baixa',
            encerradaEm: null,
            tramitacoes: [
              {
                criadaEm: h(3),
                descricao: 'Checklist concluído',
                autorNome: 'Beto',
                setorDe: 'Pré',
                setorPara: 'Recepção',
                statusPara: 'ABERTA',
                comentario: null,
              },
              {
                criadaEm: h(5),
                descricao: 'Cliente vai enviar arquivo novo',
                autorNome: 'Ana',
                setorDe: 'Recepção',
                setorPara: 'Recepção',
                statusPara: 'AGUARDANDO_ARQUIVO',
                comentario: null,
              },
            ],
          },
        ],
        alteracoes: [],
        aprovacoes: [],
        correcoes: [],
        registros: [
          {
            em: h(4),
            acao: 'CLIENT_NOTIFIED_EMAIL',
            autor: 'Ana',
            snapshot: { contact: 'Mario' },
          },
        ],
      },
      h(10),
    );
    expect(
      l.etapas.map((e) => [
        e.titulo,
        e.setor,
        e.duracaoMs / 3600_000,
        e.fim === null,
      ]),
    ).toEqual([
      ['Na fila — checklist', 'Pré', 1, false],
      ['Preenchendo — checklist', 'Pré', 2, false],
      ['Pendência com o setor (arquivo)', 'Recepção', 2, false],
      ['Aguardando arquivo do cliente (arquivo)', 'Recepção', 5, true],
    ]);
    expect(l.porSetor).toEqual([
      { setor: 'Recepção', duracaoMs: 7 * 3600_000, etapas: 2 },
      { setor: 'Pré', duracaoMs: 3 * 3600_000, etapas: 2 },
    ]);
    expect(l.fim).toBeNull();
    expect(l.totalMs).toBe(10 * 3600_000);
    expect(l.eventos.map((e) => e.titulo)).toContain(
      'Cliente avisado por e-mail',
    );
  });
});

describe('Linha do tempo — integração', () => {
  const db = prisma as unknown as PrismaService;
  const realtime = {
    emitNotification: jest.fn(),
    emitChecklistAtualizado: jest.fn(), emitChecklistExcluido: jest.fn(), quemEstaNaOp: jest.fn().mockResolvedValue([]),
  } as unknown as RealtimeGateway;
  const auditLog = new AuditLogService(db);
  const acessos = new AcessosService(db, auditLog);
  const pendencias = new PendenciasService(
    db,
    acessos,
    new NotificationsService(db, realtime),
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
  const aprovacoes = new AprovacoesService(
    db,
    acessos,
    pendencias,
    auditLog,
    realtime,
  );
  const linha = new LinhaTempoService(db);

  let c: Awaited<ReturnType<typeof cenarioFluxo>>;
  let recepcao: AuthenticatedUser;
  let pre: AuthenticatedUser;
  let admin: AuthenticatedUser;
  let pcp: AuthenticatedUser;

  beforeEach(async () => {
    await cleanDatabase();
    c = await cenarioFluxo();
    recepcao = await createUser(Role.USUARIO, c.rec.id);
    pre = await createUser(Role.USUARIO, c.pre.id);
    admin = await createUser(Role.ADMIN, null);
    pcp = await createUser(Role.USUARIO, c.pcp.id);
  });
  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  it('junta abertura, rodada, pendências separadas e aprovação; depois de excluída a OP ainda é achada pela auditoria', async () => {
    await prisma.modelo.update({
      where: { id: c.modelo.id },
      data: { setorArquivoId: c.rec.id, setorEstruturaId: c.pcp.id },
    });
    const ck = await checklists.criar(
      {
        referencia: 'P70001',
        clientId: c.cliente.id,
        enderecoRede: '\\\\srv\\P70001',
      },
      recepcao,
    );
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(
      ck.id,
      { problemasArquivo: 'imagem baixa' },
      pre,
    );
    await checklists.concluir(
      ck.id,
      {
        respostas: [
          { itemId: c.itens.paginas.id, valor: 'PROBLEMA' },
          { itemId: c.itens.sangria.id, valor: 'OK' },
          { itemId: c.itens.prova.id, valor: 'true' },
          { itemId: c.itens.obs.id, valor: '' },
        ],
      },
      pre,
    );
    await aprovacoes.registrar(
      ck.id,
      { resultado: 'APROVADO', meio: 'EMAIL', aprovadorNome: 'Mario' },
      recepcao,
    );

    const l = await linha.montar(ck.id);
    expect(l.op).toMatchObject({
      referencia: 'P70001',
      status: 'COM_PENDENCIA',
    });
    const titulos = l.eventos.map((e) => e.titulo);
    expect(titulos[0]).toBe('OP aberta');
    expect(titulos).toEqual(
      expect.arrayContaining([
        'Checklist na fila',
        'Checklist assumido',
        'Checklist concluído',
        'Cliente aprovou — versão original',
      ]),
    );
    expect(
      l.eventos
        .filter((e) => e.tipo === 'PENDENCIA')
        .map((e) => e.parte)
        .sort(),
    ).toEqual(['ARQUIVO', 'ARQUIVO', 'ESTRUTURA']);
    expect(l.etapas.find((e) => e.parte === 'ESTRUTURA')).toMatchObject({
      setor: c.pcp.name,
      fim: null,
    });
    expect(l.etapas.find((e) => e.parte === 'ARQUIVO')?.fim).not.toBeNull();
    expect(l.fim).toBeNull();

    expect(await linha.buscar('p7000')).toMatchObject([
      { id: ck.id, status: 'COM_PENDENCIA' },
    ]);
    const estrutura = await prisma.pendencia.findFirstOrThrow({
      where: { checklistId: ck.id, parte: 'ESTRUTURA' },
    });
    await pendencias.executar(estrutura.id, c.acoes.aceitar.id, {}, pcp);
    const aprovada = await linha.montar(ck.id);
    expect(aprovada.op.status).toBe('APROVADO');
    expect(aprovada.fim).not.toBeNull();
    await checklists.excluir(ck.id, admin);
    expect(await linha.buscar('P70001')).toMatchObject([
      { id: ck.id, status: 'EXCLUIDA', referencia: 'P70001' },
    ]);
    const depois = await linha.montar(ck.id);
    expect(depois.op.status).toBe('EXCLUIDA');
    expect(depois.eventos.map((e) => e.titulo)).toEqual([
      'OP aberta',
      'Rodada 1 concluída',
      expect.stringMatching(/^Cliente aprovou/),
      'Aceitar divergência',
      'OP excluída',
    ]);
  });
});
