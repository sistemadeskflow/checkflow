import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { NivelAcessoSetor, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChecklistsService } from '../checklists/checklists.service';
import { LinhaTempoService } from '../linha-tempo/linha-tempo.service';
import { PendenciasService } from './pendencias.service';
import { RecadosService } from './recados.service';
import {
  cenarioFluxo,
  cleanDatabase,
  createUser,
  darAcesso,
  prisma,
} from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

describe('Recado entre setores', () => {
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
  const recados = new RecadosService(db, acessos, notifications, realtime);

  let c: Awaited<ReturnType<typeof cenarioFluxo>>;
  let recepcao: AuthenticatedUser;
  let pre: AuthenticatedUser;
  let comercial: AuthenticatedUser;

  beforeEach(async () => {
    await cleanDatabase();
    c = await cenarioFluxo();
    recepcao = await createUser(Role.USUARIO, c.rec.id);
    pre = await createUser(Role.USUARIO, c.pre.id);
    comercial = await createUser(Role.USUARIO, c.com.id);
  });
  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  it('Comercial manda recado ao card do arquivo na Recepção: não move nada, destaca o card, notifica; Recepção dá ciente com resposta', async () => {
    await prisma.modelo.update({
      where: { id: c.modelo.id },
      data: { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id },
    });
    const ck = await checklists.criar(
      {
        referencia: 'P80001',
        clientId: c.cliente.id,
        enderecoRede: '\\srv\P80001',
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
    const arquivo = await prisma.pendencia.findFirstOrThrow({
      where: { checklistId: ck.id, parte: 'ARQUIVO' },
    });
    expect(arquivo.setorAtualId).toBe(c.rec.id);

    const r = await recados.enviar(
      arquivo.id,
      {
        texto:
          'Orçamento será revisto, mas pode imprimir as provas e mandar para aprovação',
      },
      comercial,
    );
    expect(r.setorDeId).toBe(c.com.id);
    const depois = await prisma.pendencia.findUniqueOrThrow({
      where: { id: arquivo.id },
    });
    expect(depois).toMatchObject({
      setorAtualId: c.rec.id,
      status: arquivo.status,
    });
    expect(
      await prisma.notification.count({
        where: { userId: recepcao.id, type: 'RECADO' },
      }),
    ).toBe(1);

    const quadro = await pendencias.listar({ ativas: true });
    expect(quadro.find((p) => p.id === arquivo.id)!.recados).toMatchObject([
      { setorDe: { name: c.com.name } },
    ]);

    // só quem está com o card dá ciente
    await expect(
      recados.ciente(arquivo.id, r.id, {}, comercial),
    ).rejects.toThrow(ForbiddenException);
    await recados.ciente(
      arquivo.id,
      r.id,
      { resposta: 'Provas saem hoje' },
      recepcao,
    );
    await expect(
      recados.ciente(arquivo.id, r.id, {}, recepcao),
    ).rejects.toThrow(BadRequestException);
    expect(
      (await pendencias.listar({ ativas: true })).find(
        (p) => p.id === arquivo.id,
      )!.recados,
    ).toEqual([]);
    expect(
      await prisma.notification.count({
        where: { userId: comercial.id, type: 'RECADO_CIENTE' },
      }),
    ).toBe(1);

    const linha = await new LinhaTempoService(db).montar(ck.id);
    expect(
      linha.eventos.filter((e) => e.tipo === 'RECADO').map((e) => e.detalhe),
    ).toEqual([
      'Orçamento será revisto, mas pode imprimir as provas e mandar para aprovação',
      'Provas saem hoje',
    ]);
  });

  it('quem só visualiza não manda recado', async () => {
    const ck = await checklists.criar(
      {
        referencia: 'P80002',
        clientId: c.cliente.id,
        enderecoRede: '\\srv\P80002',
      },
      recepcao,
    );
    await checklists.assumir(ck.id, pre);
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
    const pend = await prisma.pendencia.findFirstOrThrow({
      where: { checklistId: ck.id },
    });
    const visitante = await createUser(Role.USUARIO, null);
    await darAcesso(visitante.id, c.rec.id, NivelAcessoSetor.VISUALIZAR);
    await expect(
      recados.enviar(pend.id, { texto: 'oi tudo bem' }, visitante),
    ).rejects.toThrow(ForbiddenException);
  });
});
