import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PendenciasService } from '../pendencias/pendencias.service';
import { LinhaTempoService } from '../linha-tempo/linha-tempo.service';
import { ChecklistsService } from './checklists.service';
import { ServicosRealizadosService } from './servicos-realizados.service';
import {
  cenarioFluxo,
  cleanDatabase,
  createUser,
  prisma,
} from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

describe('Serviços realizados (prova montada, InSite…)', () => {
  const db = prisma as unknown as PrismaService;
  const realtime = {
    emitNotification: jest.fn(),
    emitChecklistAtualizado: jest.fn(),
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
  const servicos = new ServicosRealizadosService(
    db,
    acessos,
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

  it('Recepção/Pré ticam o serviço (quando e quem); PCP não; desmarca quem marcou; fica na linha do tempo', async () => {
    const montada = await prisma.masterDataItem.create({
      data: { category: 'SERVICO', name: `Prova montada ${Date.now()}` },
    });
    const insite = await prisma.masterDataItem.create({
      data: { category: 'SERVICO', name: `InSite ${Date.now()}` },
    });
    const outro = await prisma.masterDataItem.create({
      data: { category: 'SERVICO', name: `Outro ${Date.now()}` },
    });
    const ck = await checklists.criar(
      {
        referencia: 'P90001',
        clientId: c.cliente.id,
        enderecoRede: '\\srv\P90001',
        servicosIds: [montada.id, insite.id],
      },
      recepcao,
    );

    expect(await servicos.podeMarcar(pcp)).toBe(false);
    await expect(
      servicos.marcar(ck.id, montada.id, undefined, pcp),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      servicos.marcar(ck.id, outro.id, undefined, pre),
    ).rejects.toThrow(/O que realizar/);

    const feito = await servicos.marcar(
      ck.id,
      montada.id,
      'saiu com o motoboy',
      pre,
    );
    expect(feito).toMatchObject({
      servicoNome: montada.name,
      feitoPorNome: pre.name,
      observacao: 'saiu com o motoboy',
    });
    expect(feito.feitoEm).toBeInstanceOf(Date);
    await expect(
      servicos.marcar(ck.id, montada.id, undefined, recepcao),
    ).rejects.toThrow(BadRequestException);

    const lista = await checklists.listar({});
    expect(lista[0].servicosRealizados).toMatchObject([
      { servicoId: montada.id, feitoPorNome: pre.name },
    ]);

    // desmarcar: só quem marcou (ou a gestão)
    await expect(
      servicos.desmarcar(ck.id, montada.id, recepcao),
    ).rejects.toThrow(ForbiddenException);
    await servicos.desmarcar(ck.id, montada.id, pre);
    expect(
      await prisma.servicoRealizado.count({ where: { checklistId: ck.id } }),
    ).toBe(0);

    const linha = await new LinhaTempoService(db).montar(ck.id);
    expect(linha.eventos.map((e) => e.titulo)).toEqual(
      expect.arrayContaining([
        `${montada.name} realizado`,
        `${montada.name} desmarcado`,
      ]),
    );
  });
});
