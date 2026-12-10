import { ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PendenciasService } from '../pendencias/pendencias.service';
import { ChecklistsService } from './checklists.service';
import { cenarioFluxo, cleanDatabase, createUser, prisma } from '../../test-utils/db';

describe('Excluir OP em uso por outros setores', () => {
  const db = prisma as unknown as PrismaService;
  const quemEstaNaOp = jest.fn().mockResolvedValue([]);
  const emitChecklistExcluido = jest.fn();
  const realtime = {
    emitNotification: jest.fn(),
    emitChecklistAtualizado: jest.fn(),
    emitChecklistExcluido,
    quemEstaNaOp,
  } as unknown as RealtimeGateway;
  const auditLog = new AuditLogService(db);
  const acessos = new AcessosService(db, auditLog);
  const pendencias = new PendenciasService(db, acessos, new NotificationsService(db, realtime), realtime, auditLog);
  const checklists = new ChecklistsService(db, acessos, pendencias, auditLog, {} as MailService, realtime);

  beforeEach(async () => {
    await cleanDatabase();
    jest.clearAllMocks();
    quemEstaNaOp.mockResolvedValue([]);
  });
  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  async function cenario() {
    const c = await cenarioFluxo();
    const recepcao = await createUser(Role.USUARIO, c.rec.id);
    const pre = await createUser(Role.USUARIO, c.pre.id);
    const admin = await createUser(Role.ADMIN, null);
    const op = await checklists.criar({ referencia: 'P95001', clientId: c.cliente.id, enderecoRede: 'x:/P95001' }, recepcao);
    return { c, pre, admin, op };
  }

  it('checklist assumido por outro: barra e não apaga; confirmado apaga, registra, avisa o setor e as telas', async () => {
    const { pre, admin, op } = await cenario();
    await checklists.assumir(op.id, pre);
    await expect(checklists.excluir(op.id, admin)).rejects.toThrow(ConflictException);
    expect(await prisma.checklist.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'CHECKLIST_DELETED', entityId: op.id } })).toBe(0);

    await checklists.excluir(op.id, admin, true);
    expect(await prisma.checklist.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'CHECKLIST_DELETED', entityId: op.id, actorId: admin.id } })).toBe(1);
    expect(emitChecklistExcluido).toHaveBeenCalledWith(op.id, 'P95001', admin.name);
    expect(await prisma.notification.findMany({ where: { userId: pre.id, type: 'OP_EXCLUIDA' } })).toMatchObject([{ checklistId: null }]);
  });

  it('só com a tela aberta por outra pessoa também pede confirmação; a própria tela de quem apaga não conta', async () => {
    const { pre, admin, op } = await cenario();
    quemEstaNaOp.mockResolvedValue([
      { userId: admin.id, nome: admin.name, setor: null, preenchendo: false },
      { userId: pre.id, nome: pre.name, setor: 'Pré', preenchendo: true },
    ]);
    expect((await checklists.emUso(op.id, admin)).pessoas).toEqual([{ nome: pre.name, setor: 'Pré', preenchendo: true }]);
    await expect(checklists.excluir(op.id, admin)).rejects.toThrow(/preenchendo/);

    quemEstaNaOp.mockResolvedValue([{ userId: admin.id, nome: admin.name, setor: null, preenchendo: false }]);
    await checklists.excluir(op.id, admin);
    expect(await prisma.checklist.count()).toBe(0);
  });
});
