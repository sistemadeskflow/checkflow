import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChecklistsService } from '../checklists/checklists.service';
import { PendenciasService } from '../pendencias/pendencias.service';
import { AlteracoesService } from './alteracoes.service';
import {
  cenarioFluxo,
  cleanDatabase,
  createUser,
  prisma,
} from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

describe('Alterações do cliente (REV1, REV2…) — integração', () => {
  const db = prisma as unknown as PrismaService;
  const realtime = {
    emitNotification: jest.fn(),
    emitChecklistAtualizado: jest.fn(), emitChecklistExcluido: jest.fn(), quemEstaNaOp: jest.fn().mockResolvedValue([]),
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

  let c: Awaited<ReturnType<typeof cenarioFluxo>>;
  let recepcao: AuthenticatedUser;
  let pre: AuthenticatedUser;
  let pre2: AuthenticatedUser;
  let pcp: AuthenticatedUser;
  let opId: string;

  beforeEach(async () => {
    await cleanDatabase();
    c = await cenarioFluxo();
    recepcao = await createUser(Role.USUARIO, c.rec.id);
    pre = await createUser(Role.USUARIO, c.pre.id);
    pre2 = await createUser(Role.USUARIO, c.pre.id);
    pcp = await createUser(Role.USUARIO, c.pcp.id);
    opId = (
      await checklists.criar(
        {
          referencia: 'P40001',
          clientId: c.cliente.id,
          enderecoRede: '\\\\srv\\P40001',
        },
        recepcao,
      )
    ).id;
  });

  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  const registrar = (
    user: AuthenticatedUser,
    itens = [{ paginas: '5', descricao: 'trocar foto' }],
    extra = {},
  ) =>
    alteracoes.registrar(
      { checklistId: opId, canal: 'EMAIL', itens, ...extra },
      user,
    );

  it('recepção e pré registram; cada envio vira a próxima REV e avisa a pré-impressão', async () => {
    const rev1 = await registrar(recepcao, [
      { paginas: '5', descricao: 'trocar foto' },
      { paginas: '12-14', descricao: 'corrigir texto' },
    ]);
    const rev2 = await registrar(
      pre,
      [{ paginas: 'capa', descricao: 'mudar cor do título' }],
      { recebidaEm: new Date(Date.now() - 3600_000).toISOString() },
    );
    expect([rev1.numero, rev2.numero]).toEqual([1, 2]);
    expect(rev1.itens.map((i) => i.paginas)).toEqual(['5', '12-14']);
    expect(rev1.status).toBe('RECEBIDA');
    // avisa quem executa na pré (menos quem registrou)
    expect(
      await prisma.notification.count({
        where: { userId: pre2.id, type: 'ALTERACAO_RECEBIDA' },
      }),
    ).toBe(2);

    const quadro = await alteracoes.quadro();
    expect(quadro.alertaHoras).toBe(3);
    expect(quadro.alteracoes.map((a) => a.numero)).toEqual([2, 1]); // mais antiga primeiro (recebida há 1h)

    // quem recebe nem sempre sabe o que muda: sem itens, só a descrição breve
    const rev3 = await registrar(recepcao, [], {
      observacao: 'cliente mandou PDF novo, ver e-mail',
    });
    expect({
      numero: rev3.numero,
      itens: rev3.itens.length,
      obs: rev3.observacao,
    }).toEqual({
      numero: 3,
      itens: 0,
      obs: 'cliente mandou PDF novo, ver e-mail',
    });
    await alteracoes.assumir(rev1.id, pre2);
    await alteracoes.concluir(
      rev1.id,
      {
        itens: rev1.itens.map((i) => ({ id: i.id, feito: true })),
        resultado: 'feito',
      },
      pre2,
    );

    await expect(
      registrar(recepcao, undefined, {
        recebidaEm: new Date(Date.now() + 86400_000).toISOString(),
      }),
    ).rejects.toThrow(/futuro/);
  });

  it('pré assume, marca itens, conclui descrevendo; item não feito precisa de nota; REVs em ordem', async () => {
    const rev1 = await registrar(recepcao, [
      { paginas: '5', descricao: 'trocar foto' },
      { paginas: '9', descricao: 'trocar logo' },
    ]);
    const rev2 = await registrar(recepcao);

    // só quem executa na pré
    await expect(alteracoes.assumir(rev1.id, pcp)).rejects.toThrow(
      ForbiddenException,
    );
    await alteracoes.assumir(rev1.id, pre);
    await expect(alteracoes.assumir(rev1.id, pre2)).rejects.toThrow(
      /já está com/,
    );

    // REV2 não conclui antes da REV1
    await alteracoes.assumir(rev2.id, pre2);
    await expect(
      alteracoes.concluir(
        rev2.id,
        { resultado: 'feito', itens: [{ id: rev2.itens[0].id, feito: true }] },
        pre2,
      ),
    ).rejects.toThrow(/Conclua a REV1/);

    // progresso salvo; outro não mexe
    await alteracoes.progresso(
      rev1.id,
      {
        itens: [
          { id: rev1.itens[0].id, feito: true, nota: 'foto nova aplicada' },
        ],
      },
      pre,
    );
    await expect(
      alteracoes.progresso(rev1.id, { itens: [] }, pre2),
    ).rejects.toThrow(ConflictException);

    // item 2 não feito sem nota → barra
    const itens = [
      { id: rev1.itens[0].id, feito: true },
      { id: rev1.itens[1].id, feito: false },
    ];
    await expect(
      alteracoes.concluir(rev1.id, { resultado: 'trocada a foto', itens }, pre),
    ).rejects.toThrow(/pág\. 9/);
    itens[1] = {
      ...itens[1],
      nota: 'cliente não mandou o logo',
    } as (typeof itens)[number];
    const feita = await alteracoes.concluir(
      rev1.id,
      { resultado: 'Trocada a foto da p.5; logo pendente do cliente', itens },
      pre,
    );
    expect(feita).toMatchObject({
      status: 'CONCLUIDA',
      concluidaPor: { id: pre.id },
      resultado: 'Trocada a foto da p.5; logo pendente do cliente',
    });
    expect(feita.itens.map((i) => [i.feito, i.nota])).toEqual([
      [true, null],
      [false, 'cliente não mandou o logo'],
    ]);

    await alteracoes.concluir(
      rev2.id,
      { resultado: 'ok', itens: [{ id: rev2.itens[0].id, feito: true }] },
      pre2,
    );
    // a OP não sai do lugar
    expect(
      (await prisma.checklist.findUniqueOrThrow({ where: { id: opId } }))
        .status,
    ).toBe('EM_PREENCHIMENTO');
  });

  it('devolver ao quadro, substituir revisões não assumidas e cancelar', async () => {
    const rev1 = await registrar(recepcao);
    await alteracoes.assumir(rev1.id, pre);
    await expect(alteracoes.liberar(rev1.id, pre2)).rejects.toThrow(
      ConflictException,
    );
    expect((await alteracoes.liberar(rev1.id, pre)).status).toBe('RECEBIDA');

    const rev2 = await registrar(recepcao);
    // cliente reenviou tudo: REV1 e REV2 (não assumidas) ficam substituídas
    const rev3 = await registrar(recepcao, undefined, {
      substituiAnteriores: true,
    });
    const todas = await alteracoes.daOp(opId);
    expect(todas.map((a) => [a.numero, a.status])).toEqual([
      [1, 'SUBSTITUIDA'],
      [2, 'SUBSTITUIDA'],
      [3, 'RECEBIDA'],
    ]);
    expect(todas[0].motivoEncerramento).toBe('Substituída pela REV3');
    await expect(alteracoes.assumir(rev2.id, pre)).rejects.toThrow(
      /substituída/,
    );

    // quem registrou cancela; PCP (não registrou nem executa) não
    await expect(
      alteracoes.cancelar(rev3.id, { motivo: 'engano' }, pcp),
    ).rejects.toThrow(ForbiddenException);
    expect(
      (
        await alteracoes.cancelar(
          rev3.id,
          { motivo: 'cliente desistiu' },
          recepcao,
        )
      ).status,
    ).toBe('CANCELADA');
    await expect(
      alteracoes.cancelar(rev3.id, { motivo: 'de novo' }, recepcao),
    ).rejects.toThrow(ConflictException);
  });

  it('concluída some do quadro depois dos dias configurados e continua no histórico (filtro)', async () => {
    const rev1 = await registrar(recepcao, [], {
      observacao: 'trocar logo do rodapé',
    });
    await alteracoes.assumir(rev1.id, pre2);
    await alteracoes.concluir(
      rev1.id,
      { itens: [], resultado: 'logo trocado' },
      pre2,
    );
    const rev2 = await registrar(recepcao, [], { observacao: 'texto novo' });
    await alteracoes.cancelar(rev2.id, { motivo: 'cliente desistiu' }, pre2);

    await prisma.appSettings.upsert({
      where: { id: 1 },
      update: { diasConcluidasAlteracao: 5 },
      create: { id: 1, diasConcluidasAlteracao: 5 },
    });
    expect((await alteracoes.quadro()).diasConcluidas).toBe(5);
    expect((await alteracoes.quadro()).alteracoes.map((a) => a.numero)).toEqual(
      [1],
    );
    await prisma.alteracaoOp.update({
      where: { id: rev1.id },
      data: { concluidaEm: new Date(Date.now() - 6 * 86400_000) },
    });
    expect((await alteracoes.quadro()).alteracoes).toEqual([]);

    expect((await alteracoes.historico({})).map((a) => a.numero)).toEqual([
      2, 1,
    ]);
    expect(
      (await alteracoes.historico({ q: 'LOGO' })).map((a) => a.numero),
    ).toEqual([1]);
    expect(
      (await alteracoes.historico({ q: 'P40001', status: 'CANCELADA' })).map(
        (a) => a.numero,
      ),
    ).toEqual([2]);
    const hoje = new Date();
    const dia = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    expect(await alteracoes.historico({ de: dia, ate: dia })).toHaveLength(2);
    expect(await alteracoes.historico({ ate: '2020-01-01' })).toHaveLength(0);
  });

  it('pasta da revisão: informada vale; em branco monta pela configuração (ou pasta da OP + REVn)', async () => {
    expect((await registrar(recepcao)).enderecoRede).toBe(
      '\\\\srv\\P40001\\REV1',
    );
    expect(
      (
        await registrar(recepcao, undefined, {
          enderecoRede: '\\\\outro\\lugar',
        })
      ).enderecoRede,
    ).toBe('\\\\outro\\lugar');
    await prisma.appSettings.create({
      data: { id: 1, pastaAlteracoes: '\\\\srv\\Alteracoes\\{op}' },
    });
    expect((await registrar(recepcao)).enderecoRede).toBe(
      '\\\\srv\\Alteracoes\\P40001\\REV3',
    );
  });

  it('OP cancelada não recebe alteração; excluir a OP leva as alterações junto', async () => {
    await registrar(recepcao);
    await checklists.excluir(opId, await createUser(Role.ADMIN));
    expect(await prisma.alteracaoOp.count()).toBe(0);

    const outra = await checklists.criar(
      {
        referencia: 'P40002',
        clientId: c.cliente.id,
        enderecoRede: '\\\\srv\\x',
      },
      recepcao,
    );
    await prisma.checklist.update({
      where: { id: outra.id },
      data: { status: 'CANCELADO' },
    });
    await expect(
      alteracoes.registrar(
        { checklistId: outra.id, itens: [{ descricao: 'x x' }] },
        recepcao,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
