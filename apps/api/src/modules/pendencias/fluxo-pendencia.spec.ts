import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NivelAcessoSetor, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AcessosService } from '../acessos/acessos.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ChecklistsService } from '../checklists/checklists.service';
import { ModelosService } from '../modelos/modelos.service';
import { ImagensService } from '../checklists/imagens.service';
import { OrcadoService } from '../checklists/orcado.service';
import { diferencasFicha } from '../checklists/dominio/ficha-diff';
import { jdfExemplo } from '../../test-utils/jdf-exemplo';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PendenciasService } from './pendencias.service';
import { cenarioFluxo, cleanDatabase, createUser, darAcesso, prisma } from '../../test-utils/db';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

describe('Recepção → fila → preenchimento → pendência entre setores (integração)', () => {
  const db = prisma as unknown as PrismaService;
  const realtime = { emitNotification: jest.fn(), emitChecklistAtualizado: jest.fn(), emitChecklistExcluido: jest.fn(), quemEstaNaOp: jest.fn().mockResolvedValue([]) } as unknown as RealtimeGateway;
  const mail = { send: jest.fn() } as unknown as MailService;
  const auditLog = new AuditLogService(db);
  const acessos = new AcessosService(db, auditLog);
  const notifications = new NotificationsService(db, realtime);
  const pendencias = new PendenciasService(db, acessos, notifications, realtime, auditLog);
  const checklists = new ChecklistsService(db, acessos, pendencias, auditLog, mail, realtime);
  const modelos = new ModelosService(db, auditLog);
  const imagens = new ImagensService(db, auditLog, realtime);
  const orcado = new OrcadoService(db, auditLog, realtime);

  let c: Awaited<ReturnType<typeof cenarioFluxo>>;
  let recepcao: AuthenticatedUser;
  let pre: AuthenticatedUser;
  let pre2: AuthenticatedUser;
  let pcp: AuthenticatedUser;
  let com: AuthenticatedUser;

  beforeEach(async () => {
    await cleanDatabase();
    c = await cenarioFluxo();
    recepcao = await createUser(Role.USUARIO, c.rec.id);
    pre = await createUser(Role.USUARIO, c.pre.id);
    pre2 = await createUser(Role.USUARIO, c.pre.id);
    pcp = await createUser(Role.USUARIO, c.pcp.id);
    com = await createUser(Role.USUARIO, c.com.id);
  });

  afterAll(async () => {
    await cleanDatabase();
    await prisma.$disconnect();
  });

  const abrirOp = (op = 'R25001') => checklists.criar({ referencia: op, clientId: c.cliente.id, enderecoRede: `\\\\srv\\trabalhos\\${op}` }, recepcao);

  const respostas = (paginas: string, sangria = 'OK') => [
    { itemId: c.itens.paginas.id, valor: paginas },
    { itemId: c.itens.sangria.id, valor: sangria },
    { itemId: c.itens.prova.id, valor: 'true' },
    { itemId: c.itens.obs.id, valor: '' },
  ];

  /** Recepção abre a OP; operador da pré assume na fila e conclui. */
  async function opConferida(paginas: string, sangria = 'OK', obs = '') {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    const r = respostas(paginas, sangria);
    r[3].valor = obs;
    await checklists.concluir(ck.id, { respostas: r }, pre);
    return ck;
  }

  const pendenciaDe = (checklistId: string) => prisma.pendencia.findFirstOrThrow({ where: { checklistId } });

  it('recepção abre a OP com cliente e endereço de rede; entra na fila da pré-impressão (e não na do PCP)', async () => {
    const ck = await abrirOp();
    const fila = await checklists.fila(pre);
    expect(fila.map((r) => r.checklistId)).toEqual([ck.id]);
    expect(fila[0].checklist.client.name).toBe(c.cliente.name);
    expect(fila[0].responsavel).toBeNull();
    expect(await checklists.fila(pcp)).toEqual([]);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).enderecoRede).toBe('\\\\srv\\trabalhos\\R25001');
  });

  it('não deixa abrir duas vezes a mesma OP', async () => {
    await abrirOp('R1');
    await expect(abrirOp('r1')).rejects.toThrow(ConflictException);
  });

  it('operador assume: outro operador não assume nem conclui; devolver à fila libera', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await expect(checklists.assumir(ck.id, pre2)).rejects.toThrow(/já foi assumido/);
    await expect(checklists.concluir(ck.id, { respostas: respostas('OK') }, pre2)).rejects.toThrow(ConflictException);
    await expect(checklists.liberar(ck.id, pre2)).rejects.toThrow(ForbiddenException);
    await checklists.liberar(ck.id, pre);
    await checklists.assumir(ck.id, pre2);
    expect((await checklists.fila(pre))[0].responsavel?.id).toBe(pre2.id);
  });

  it('quem não executa no setor da fila não assume', async () => {
    const ck = await abrirOp();
    await expect(checklists.assumir(ck.id, pcp)).rejects.toThrow(ForbiddenException);
  });

  it('todos os itens OK/Problema/N-A precisam ser conferidos', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await expect(checklists.concluir(ck.id, { respostas: [{ itemId: c.itens.paginas.id, valor: 'OK' }] }, pre)).rejects.toThrow(/Sangria/);
  });

  it('tudo OK → vai automaticamente para o PCP conferir com o orçamento; PCP aprova', async () => {
    const ck = await opConferida('OK');
    const pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id, motivo: 'Checklist concluído — conferir com o orçamento no ERP' });
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).status).toBe('COM_PENDENCIA');
    await pendencias.executar(pend.id, c.acoes.aceitar.id, {}, pcp);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).status).toBe('APROVADO');
  });

  it('não bateu com o orçamento → PCP → Comercial devolve com orçamento alterado → PCP aprova', async () => {
    const ck = await opConferida('PROBLEMA', 'OK', 'arquivo veio com 28 páginas, orçado 32');
    let pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id });
    expect(pend.motivo).toBe('Problema em: Nº de páginas confere com o orçado — Obs.: Observações: arquivo veio com 28 páginas, orçado 32');

    await expect(pendencias.executar(pend.id, c.acoes.liberar.id, {}, pcp)).rejects.toThrow(BadRequestException);
    expect(await pendencias.acoesDisponiveis(pend.id, com)).toEqual([]);

    await pendencias.executar(pend.id, c.acoes.comercial.id, { comentario: 'cliente confirma 28' }, pcp);
    pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'ABERTA', setorAtualId: c.com.id });

    await expect(pendencias.executar(pend.id, c.acoes.alterarOrcamento.id, {}, com)).rejects.toThrow(/Nº orçamento/);
    await pendencias.executar(pend.id, c.acoes.alterarOrcamento.id, { dados: { orcamentoNumero: '1234-B', orcamentoValor: '1.500,00' } }, com);
    const checklist = await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } });
    expect(checklist.orcamentoNumero).toBe('1234-B');
    expect(Number(checklist.orcamentoValor)).toBe(1500);

    pend = await pendenciaDe(ck.id);
    expect(pend.setorAtualId).toBe(c.pcp.id);
    await pendencias.executar(pend.id, c.acoes.aceitar.id, {}, pcp);
    expect((await pendenciaDe(ck.id)).status).toBe('RESOLVIDA');
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).status).toBe('APROVADO');
  });

  it('PCP reenvia para a pré (dúvida) → volta à fila (rodada 2, com as respostas anteriores) → concluída volta ao PCP', async () => {
    const ck = await opConferida('PROBLEMA');
    const pend = await pendenciaDe(ck.id);
    await expect(pendencias.executar(pend.id, c.acoes.revisao.id, {}, pcp)).rejects.toThrow(/comentário/);
    await pendencias.executar(pend.id, c.acoes.revisao.id, { comentario: 'confira as páginas em branco' }, pcp);

    const fila = await checklists.fila(pre2);
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ numero: 2, responsavelId: null });
    const rodada2 = await prisma.rodada.findFirstOrThrow({ where: { checklistId: ck.id, numero: 2 }, include: { respostas: true } });
    expect(rodada2.respostas.find((r) => r.itemId === c.itens.paginas.id)?.valor).toBe('PROBLEMA');

    await checklists.assumir(ck.id, pre2);
    await checklists.concluir(ck.id, { respostas: respostas('OK') }, pre2);
    expect(await pendenciaDe(ck.id)).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id });
  });

  it('Comercial "virá novo arquivo" → aguarda → "arquivo recebido" reabre → ainda com problema volta ao PCP', async () => {
    const ck = await opConferida('PROBLEMA');
    let pend = await pendenciaDe(ck.id);
    await pendencias.executar(pend.id, c.acoes.comercial.id, {}, pcp);
    await pendencias.executar(pend.id, c.acoes.novoArquivo.id, { comentario: 'cliente reenvia amanhã' }, com);
    pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'AGUARDANDO_ARQUIVO', setorAtualId: c.pre.id });

    await pendencias.executar(pend.id, c.acoes.arquivoRecebido.id, { dados: { arquivo: 'R25001_v2.pdf' } }, pre);
    expect((await prisma.rodada.findFirstOrThrow({ where: { checklistId: ck.id, numero: 2 } })).motivo).toContain('R25001_v2.pdf');

    await checklists.assumir(ck.id, pre);
    await checklists.concluir(ck.id, { respostas: respostas('OK', 'PROBLEMA') }, pre);
    pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id });
    expect(pend.motivo).toContain('Sangria');
  });

  /** Pré conclui com problema de arquivo (ficha) E de estrutura (nº de páginas). */
  async function opArquivoEEstrutura() {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { problemasArquivo: 'imagem em 150 ppi' }, pre);
    await checklists.concluir(ck.id, { respostas: respostas('PROBLEMA') }, pre);
    const lista = await prisma.pendencia.findMany({ where: { checklistId: ck.id }, orderBy: { parte: 'asc' } });
    return { ck, lista };
  }
  const statusOp = async (id: string) => (await prisma.checklist.findUniqueOrThrow({ where: { id } })).status;

  it('arquivo E estrutura com problema → duas pendências; cada uma anda sozinha; a OP só aprova quando as duas acabam', async () => {
    const { ck, lista } = await opArquivoEEstrutura();
    expect(lista.map((p) => [p.parte, p.setorAtualId, !!p.avisarClienteDesde, p.motivo])).toEqual([
      ['ARQUIVO', c.pcp.id, true, 'Problemas no arquivo: imagem em 150 ppi'],
      ['ESTRUTURA', c.pcp.id, false, 'Problema em: Nº de páginas confere com o orçado'],
    ]);
    const [arq, est] = lista;
    // "liberar" o arquivo não esbarra no nº de páginas (é da estrutura)
    await pendencias.executar(arq.id, c.acoes.liberar.id, {}, pcp);
    expect((await prisma.pendencia.findUniqueOrThrow({ where: { id: arq.id } })).status).toBe('RESOLVIDA');
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');
    await expect(pendencias.executar(est.id, c.acoes.liberar.id, {}, pcp)).rejects.toThrow(/sem decisão/);
    await pendencias.executar(est.id, c.acoes.aceitar.id, {}, pcp);
    expect(await statusOp(ck.id)).toBe('APROVADO');
  });

  it('separar pendência antiga (arquivo + estrutura juntos): só para destinos dos fluxos; arquivo leva o aviso; rodada nova resolve a parte corrigida', async () => {
    const { ck, lista } = await opArquivoEEstrutura();
    // como era antes: uma pendência só, com os dois motivos
    await prisma.pendencia.delete({ where: { id: lista[0].id } });
    const juntas = await prisma.pendencia.update({
      where: { id: lista[1].id },
      data: { parte: 'GERAL', motivo: 'Problemas no arquivo: imagem em 150 ppi — Problema em: Nº de páginas confere com o orçado', avisarClienteDesde: new Date() },
    });
    expect((await pendencias.listar({ ativas: true })).find((p) => p.id === juntas.id)?.podeSeparar).toBe(true);

    const destinos = await pendencias.destinosSeparar(juntas.id, pcp);
    expect(destinos.setores.map((s) => s.id).sort()).toEqual([c.pcp.id, c.pre.id, c.com.id].sort());
    await expect(pendencias.separar(juntas.id, { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id }, com)).rejects.toThrow();
    await expect(pendencias.separar(juntas.id, { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id }, pcp)).rejects.toThrow(/fluxos/);

    await prisma.acaoFluxo.create({ data: { nome: 'Encaminhar à Recepção', setorOrigemId: c.pcp.id, statusOrigem: ['ABERTA'], setorDestinoId: c.rec.id, efeito: 'ENCAMINHAR' } });
    const { arquivoId } = await pendencias.separar(juntas.id, { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id, comentario: 'páginas com o Comercial' }, pcp);
    const est = await prisma.pendencia.findUniqueOrThrow({ where: { id: juntas.id }, include: { tramitacoes: true } });
    expect(est).toMatchObject({ parte: 'ESTRUTURA', setorAtualId: c.com.id, status: 'ABERTA', avisarClienteDesde: null, motivo: 'Problema em: Nº de páginas confere com o orçado' });
    expect(est.tramitacoes.some((t) => t.descricao.startsWith('Separada'))).toBe(true);
    const arq = await prisma.pendencia.findUniqueOrThrow({ where: { id: arquivoId } });
    expect(arq).toMatchObject({ parte: 'ARQUIVO', setorAtualId: c.rec.id, status: 'ABERTA', motivo: 'Problemas no arquivo: imagem em 150 ppi' });
    expect(arq.avisarClienteDesde).toEqual(juntas.avisarClienteDesde);
    await expect(pendencias.separar(juntas.id, { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id }, com)).rejects.toThrow(/já foi separada/);

    // arquivo novo: recepção devolve ao PCP, que pede a revisão; a pré corrige o arquivo (páginas continuam)
    await pendencias.mover(arquivoId, { setorId: c.pcp.id }, recepcao);
    await pendencias.executar(arquivoId, c.acoes.revisao.id, { comentario: 'arquivo novo' }, pcp);
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { problemasArquivo: '' }, pre);
    await checklists.concluir(ck.id, { respostas: respostas('PROBLEMA') }, pre);
    expect(await prisma.pendencia.findUniqueOrThrow({ where: { id: arquivoId } })).toMatchObject({ status: 'RESOLVIDA' });
    // a estrutura não mudou: segue com o Comercial
    expect(await prisma.pendencia.findUniqueOrThrow({ where: { id: juntas.id } })).toMatchObject({ status: 'ABERTA', setorAtualId: c.com.id, parte: 'ESTRUTURA' });
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');
  });

  it('imagem baixa + páginas divergindo do orçado (sem item marcado) → separa: arquivo e estrutura', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { problemasArquivo: 'imagem baixa' }, pre);
    await checklists.concluir(ck.id, { respostas: respostas('OK'), divergenciasOrcado: ['Total de páginas: orçado 40 × ficha 44', ' ', 'Total de páginas: orçado 40 × ficha 44'] }, pre);
    const lista = await prisma.pendencia.findMany({ where: { checklistId: ck.id }, orderBy: { parte: 'asc' } });
    expect(lista.map((p) => [p.parte, p.motivo, !!p.avisarClienteDesde])).toEqual([
      ['ARQUIVO', 'Problemas no arquivo: imagem baixa', true],
      ['ESTRUTURA', 'Diverge do orçado: Total de páginas: orçado 40 × ficha 44', false],
    ]);
    // divergência não trava o "liberar" (é conferência com o ERP, não item marcado)
    await pendencias.executar(lista[1].id, c.acoes.liberar.id, {}, pcp);
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');
  });

  it('na conclusão, quem preenche escolhe o setor de cada parte (só destinos dos fluxos; fora deles fica na conferência)', async () => {
    await prisma.acaoFluxo.create({ data: { nome: 'Encaminhar à Recepção', setorOrigemId: c.pcp.id, statusOrigem: ['ABERTA'], setorDestinoId: c.rec.id, efeito: 'ENCAMINHAR' } });
    expect((await pendencias.destinosDoSetor(c.pcp.id)).map((s) => s.id).sort()).toEqual([c.pcp.id, c.pre.id, c.com.id, c.rec.id].sort());
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { problemasArquivo: 'imagem baixa' }, pre);
    await checklists.concluir(ck.id, { respostas: respostas('OK'), divergenciasOrcado: ['Total de páginas: orçado 52 × ficha 44'], destinoArquivoId: c.rec.id, destinoEstruturaId: c.com.id }, pre);
    const lista = await prisma.pendencia.findMany({ where: { checklistId: ck.id }, orderBy: { parte: 'asc' }, include: { tramitacoes: true } });
    expect(lista.map((p) => [p.parte, p.setorAtualId])).toEqual([
      ['ARQUIVO', c.rec.id],
      ['ESTRUTURA', c.com.id],
    ]);
    expect(lista[0].tramitacoes[0].descricao).toBe(`Checklist concluído — arquivo enviado para ${c.rec.name}`);

    // destino fora dos fluxos da conferência: fica na conferência
    const ck2 = await abrirOp('R25002');
    await checklists.assumir(ck2.id, pre);
    await checklists.salvarFicha(ck2.id, { problemasArquivo: 'imagem baixa' }, pre);
    const fora = await prisma.sector.create({ data: { name: 'Expedição' } });
    await checklists.concluir(ck2.id, { respostas: respostas('PROBLEMA'), destinoArquivoId: fora.id }, pre);
    expect((await prisma.pendencia.findMany({ where: { checklistId: ck2.id } })).map((p) => p.setorAtualId)).toEqual([c.pcp.id, c.pcp.id]);
  });

  it('modelo com setor padrão de cada parte: sem escolha na conclusão, arquivo → Recepção e estrutura → Comercial', async () => {
    await prisma.modelo.update({ where: { id: c.modelo.id }, data: { setorArquivoId: c.rec.id, setorEstruturaId: c.com.id } });
    const { lista } = await opArquivoEEstrutura();
    expect(lista.map((p) => [p.parte, p.setorAtualId])).toEqual([
      ['ARQUIVO', c.rec.id],
      ['ESTRUTURA', c.com.id],
    ]);
  });

  it('retorno do cliente na Recepção: "aprovou como está" encerra o arquivo (e aprova a OP); "vai enviar arquivo" → chegou → pré refaz', async () => {
    await prisma.modelo.update({ where: { id: c.modelo.id }, data: { setorArquivoId: c.rec.id, setorEstruturaId: c.pcp.id } });
    const acao = (data: Parameters<typeof prisma.acaoFluxo.create>[0]['data']) => prisma.acaoFluxo.create({ data });
    const aprovou = await acao({ nome: 'Cliente aprovou como está', setorOrigemId: c.rec.id, statusOrigem: ['ABERTA', 'AGUARDANDO_ARQUIVO'], efeito: 'RESOLVER', exigeComentario: true });
    const vaiEnviar = await acao({ nome: 'Cliente vai enviar arquivo novo', setorOrigemId: c.rec.id, statusOrigem: ['ABERTA'], setorDestinoId: c.rec.id, efeito: 'AGUARDAR_ARQUIVO' });
    const refazer = await acao({ nome: 'Arquivo novo chegou — refazer checklist', setorOrigemId: c.pre.id, statusOrigem: ['ABERTA'], setorDestinoId: c.pre.id, efeito: 'REABRIR_CHECKLIST' });

    // 1) estrutura resolvida pelo PCP; cliente aceita o arquivo como está → OP aprovada
    const { ck, lista } = await opArquivoEEstrutura();
    const [arq, est] = lista;
    await pendencias.executar(est.id, c.acoes.aceitar.id, {}, pcp);
    expect(await statusOp(ck.id)).toBe('COM_PENDENCIA');
    await expect(pendencias.executar(arq.id, aprovou.id, {}, recepcao)).rejects.toThrow(/comentário/);
    await pendencias.executar(arq.id, aprovou.id, { comentario: 'cliente segue assim (e-mail)' }, recepcao);
    expect(await statusOp(ck.id)).toBe('APROVADO');

    // 2) cliente manda arquivo novo: aguarda na Recepção → card arrastado para a pré → pré refaz → sem problema
    const ck2 = await abrirOp('R25002');
    await checklists.assumir(ck2.id, pre);
    await checklists.salvarFicha(ck2.id, { problemasArquivo: 'imagem baixa' }, pre);
    await checklists.concluir(ck2.id, { respostas: respostas('OK') }, pre);
    const unica = await pendenciaDe(ck2.id); // só arquivo: pendência única, na conferência
    await pendencias.mover(unica.id, { setorId: c.rec.id }, pcp);
    await pendencias.executar(unica.id, vaiEnviar.id, {}, recepcao);
    expect(await pendenciaDe(ck2.id)).toMatchObject({ status: 'AGUARDANDO_ARQUIVO', setorAtualId: c.rec.id });
    await pendencias.mover(unica.id, { setorId: c.pre.id, comentario: 'Arquivo novo do cliente — REV1 registrada' }, recepcao);
    await pendencias.executar(unica.id, refazer.id, {}, pre);
    await checklists.assumir(ck2.id, pre);
    await checklists.salvarFicha(ck2.id, { problemasArquivo: '' }, pre);
    await checklists.concluir(ck2.id, { respostas: respostas('OK') }, pre);
    expect(await pendenciaDe(ck2.id)).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id, motivo: 'Checklist concluído — conferir com o orçamento no ERP' });
  });

  it('correção inclui problema de arquivo depois: motivo acompanha; separar com a estrutura descrita na hora (páginas só no comentário)', async () => {
    const ck = await opConferida('OK');
    let pend = await pendenciaDe(ck.id);
    expect(pend.motivo).toBe('Checklist concluído — conferir com o orçamento no ERP');
    expect((await pendencias.listar({ ativas: true }))[0].podeSeparar).toBe(false);

    await checklists.corrigir(ck.id, { ficha: { problemasArquivo: 'imagem baixa' }, respostas: respostas('OK'), motivo: 'esqueci o arquivo' }, pre);
    pend = await pendenciaDe(ck.id);
    expect(pend.motivo).toBe('Problemas no arquivo: imagem baixa');
    expect(pend.avisarClienteDesde).not.toBeNull();
    expect((await pendencias.listar({ ativas: true }))[0].podeSeparar).toBe(true);

    const sugestao = await pendencias.destinosSeparar(pend.id, pcp);
    expect(sugestao).toMatchObject({ motivoArquivo: 'Problemas no arquivo: imagem baixa', motivoEstrutura: '' });
    await expect(pendencias.separar(pend.id, { setorArquivoId: c.com.id, setorEstruturaId: c.com.id }, pcp)).rejects.toThrow(/estrutura/);
    const { arquivoId } = await pendencias.separar(
      pend.id,
      { setorArquivoId: c.pre.id, setorEstruturaId: c.com.id, motivoEstrutura: 'Nº de páginas: orçado 44 × arquivo 43' },
      pcp,
    );
    expect(await prisma.pendencia.findUniqueOrThrow({ where: { id: pend.id } })).toMatchObject({ parte: 'ESTRUTURA', setorAtualId: c.com.id, motivo: 'Nº de páginas: orçado 44 × arquivo 43' });
    expect(await prisma.pendencia.findUniqueOrThrow({ where: { id: arquivoId } })).toMatchObject({ parte: 'ARQUIVO', setorAtualId: c.pre.id, motivo: 'Problemas no arquivo: imagem baixa' });
  });

  it('cancelar a OP numa parte cancela também a outra', async () => {
    const { ck, lista } = await opArquivoEEstrutura();
    const cancelar = await prisma.acaoFluxo.create({ data: { nome: 'Cancelar OP', setorOrigemId: c.pcp.id, statusOrigem: ['ABERTA'], efeito: 'CANCELAR' } });
    await pendencias.executar(lista[1].id, cancelar.id, {}, pcp);
    expect((await prisma.pendencia.findMany({ where: { checklistId: ck.id } })).map((p) => p.status)).toEqual(['CANCELADA', 'CANCELADA']);
    expect(await statusOp(ck.id)).toBe('CANCELADO');
  });

  it('acesso: só VISUALIZAR não age; EXECUTAR em outro setor age; gestor age em tudo', async () => {
    const ck = await opConferida('PROBLEMA');
    const pend = await pendenciaDe(ck.id);
    const visualiza = await createUser(Role.USUARIO, c.com.id);
    await darAcesso(visualiza.id, c.pcp.id, NivelAcessoSetor.VISUALIZAR);
    await expect(pendencias.executar(pend.id, c.acoes.comercial.id, {}, visualiza)).rejects.toThrow(ForbiddenException);
    const gestor = await createUser(Role.GESTOR);
    await pendencias.executar(pend.id, c.acoes.comercial.id, {}, gestor);
    expect((await pendenciaDe(ck.id)).setorAtualId).toBe(c.com.id);
  });

  it('decisão com tela desatualizada é recusada (409)', async () => {
    const ck = await opConferida('PROBLEMA');
    const pend = await pendenciaDe(ck.id);
    const versao = pend.atualizadaEm.toISOString();
    await pendencias.executar(pend.id, c.acoes.comercial.id, { versao }, pcp);
    await expect(pendencias.executar(pend.id, c.acoes.novoArquivo.id, { versao }, com)).rejects.toThrow(ConflictException);
  });

  it('arrastar no quadro: repassa para outro setor (ABERTA, com tramitação); só quem executa no setor atual', async () => {
    const ck = await opConferida('PROBLEMA');
    const pend = await pendenciaDe(ck.id);
    await expect(pendencias.mover(pend.id, { setorId: c.com.id }, com)).rejects.toThrow(ForbiddenException);
    await expect(pendencias.mover(pend.id, { setorId: c.pcp.id }, pcp)).rejects.toThrow(BadRequestException);
    await pendencias.mover(pend.id, { setorId: c.com.id, comentario: 'ver preço', versao: pend.atualizadaEm.toISOString() }, pcp);
    const depois = await pendenciaDe(ck.id);
    expect(depois.setorAtualId).toBe(c.com.id);
    expect(depois.status).toBe('ABERTA');
    const ultima = await prisma.tramitacao.findFirst({ where: { pendenciaId: pend.id }, orderBy: { criadaEm: 'desc' } });
    expect(ultima).toMatchObject({ descricao: `Repassada para ${c.com.name}`, setorDeId: c.pcp.id, setorParaId: c.com.id, comentario: 'ver preço' });
    // tela desatualizada
    await expect(pendencias.mover(pend.id, { setorId: c.pcp.id, versao: pend.atualizadaEm.toISOString() }, com)).rejects.toThrow(ConflictException);
  });

  it('aviso ao cliente: problema nasce "avisar"; marcar avisado (e aguardar arquivo), desfazer e repasse marcado', async () => {
    // conferência simples (sem problema) não pede aviso
    const ok = await abrirOp('R25002');
    await checklists.assumir(ok.id, pre);
    await checklists.concluir(ok.id, { respostas: respostas('OK') }, pre);
    expect((await pendenciaDe(ok.id)).avisarClienteDesde).toBeNull();

    const ck = await opConferida('PROBLEMA');
    const pend = await pendenciaDe(ck.id);
    expect(pend.avisarClienteDesde).toBeInstanceOf(Date);
    expect(pend.clienteAvisadoEm).toBeNull();

    // só em setor que fala com o cliente (Configurações › Setores) — PCP não fala
    await expect(pendencias.clienteAvisado(pend.id, { canal: 'TELEFONE' }, pcp)).rejects.toThrow(/não fala com o cliente/);
    await prisma.sector.updateMany({ where: { id: { in: [c.pcp.id, c.com.id] } }, data: { avisaCliente: true } });

    // só quem executa no setor em que está
    await expect(pendencias.clienteAvisado(pend.id, { canal: 'TELEFONE' }, com)).rejects.toThrow(ForbiddenException);
    await pendencias.clienteAvisado(pend.id, { canal: 'TELEFONE', observacao: 'falei com o João', aguardarArquivo: true, versao: pend.atualizadaEm.toISOString() }, pcp);
    let atual = await pendenciaDe(ck.id);
    expect(atual).toMatchObject({ status: 'AGUARDANDO_ARQUIVO', clienteAvisadoPor: pcp.name, clienteAvisadoCanal: 'TELEFONE', clienteAvisadoObs: 'falei com o João' });
    const tram = await prisma.tramitacao.findFirst({ where: { pendenciaId: pend.id }, orderBy: { criadaEm: 'desc' } });
    expect(tram).toMatchObject({ descricao: 'Cliente avisado por telefone — aguardando arquivo do cliente', comentario: 'falei com o João', statusDe: 'ABERTA', statusPara: 'AGUARDANDO_ARQUIVO' });
    await expect(pendencias.clienteAvisado(pend.id, { canal: 'EMAIL' }, pcp)).rejects.toThrow(/já foi avisado/);

    // desfazer: volta o status que o aviso mudou e a barra laranja
    await pendencias.desfazerAviso(pend.id, pcp);
    atual = await pendenciaDe(ck.id);
    expect(atual).toMatchObject({ status: 'ABERTA', clienteAvisadoEm: null, clienteAvisadoPor: null });
    expect(atual.avisarClienteDesde).toEqual(pend.avisarClienteDesde);

    // avisado e repassado marcando "avisar o cliente" = problema novo: volta a pedir aviso
    await pendencias.clienteAvisado(pend.id, { canal: 'EMAIL' }, pcp);
    await pendencias.mover(pend.id, { setorId: c.com.id, avisarCliente: true }, pcp);
    atual = await pendenciaDe(ck.id);
    expect(atual.clienteAvisadoEm).toBeNull();
    expect(atual.avisarClienteDesde!.getTime()).toBeGreaterThan(pend.avisarClienteDesde!.getTime());
    // repasse sem marcar não mexe no aviso
    await pendencias.clienteAvisado(pend.id, { canal: 'WHATSAPP' }, com);
    await pendencias.mover(pend.id, { setorId: c.pcp.id }, com);
    expect((await pendenciaDe(ck.id)).clienteAvisadoCanal).toBe('WHATSAPP');

    // P26767: avisado e "aguardando arquivo"; o arquivo chega e o card vai para a pré →
    // o aviso daquele problema acabou (não fica verde na pré); a pré marcando de novo = laranja
    await pendencias.desfazerAviso(pend.id, pcp);
    await pendencias.clienteAvisado(pend.id, { canal: 'EMAIL', aguardarArquivo: true }, pcp);
    await pendencias.mover(pend.id, { setorId: c.pre.id, comentario: 'Arquivo novo do cliente — REV1 registrada' }, pcp);
    atual = await pendenciaDe(ck.id);
    expect(atual).toMatchObject({ status: 'ABERTA', avisarClienteDesde: null, clienteAvisadoEm: null, clienteAvisadoCanal: null });
    await pendencias.mover(pend.id, { setorId: c.pcp.id, avisarCliente: true }, pre);
    atual = await pendenciaDe(ck.id);
    expect(atual.avisarClienteDesde).toBeInstanceOf(Date);
    expect(atual.clienteAvisadoEm).toBeNull();
  });

  it('avisar cliente: WhatsApp registra o aviso; e-mail exige contato com e-mail', async () => {
    const ck = await abrirOp();
    await checklists.notificarCliente(ck.id, { channel: 'WHATSAPP', message: 'Recebemos sua OP' }, recepcao);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).lastNotifiedChannel).toBe('WHATSAPP');
    expect(await checklists.avisosEnviados(ck.id)).toHaveLength(1);
    // só setor que fala com o cliente (Configurações › Setores); a gestão sempre pode
    await expect(checklists.notificarCliente(ck.id, { channel: 'WHATSAPP', message: 'x' }, pcp)).rejects.toThrow(/avisa o cliente/);
    await expect(checklists.notificarCliente(ck.id, { channel: 'EMAIL', message: 'Recebemos sua OP' }, recepcao)).rejects.toThrow(/e-mail/);
  });

  it('pasta da revisão: só Recepção, Pré-impressão e a gestão mexem; quem só visualiza não', async () => {
    for (const u of [recepcao, pre, await createUser(Role.GESTOR)]) await expect(acessos.exigirPermissao(u, 'gerenciaArquivos')).resolves.toBeUndefined();
    await expect(acessos.exigirPermissao(pcp, 'gerenciaArquivos')).rejects.toThrow(/mexe nos arquivos/);
    await darAcesso(pcp.id, c.pre.id, 'VISUALIZAR');
    await expect(acessos.exigirPermissao(pcp, 'gerenciaArquivos')).rejects.toThrow(ForbiddenException);
  });

  it('ficha técnica com elementos dinâmicos: salva, substitui a lista, e vira cópia na rodada concluída', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { tiragem: 1000, elements: [{ nome: 'Capa', tipo: 'FOLHA' }, { nome: 'Miolo', tipo: 'CADERNO', paginas: 32 }] }, pre);
    // criar e excluir elementos = reenviar a lista
    const ficha = await checklists.salvarFicha(ck.id, { elements: [{ nome: 'Miolo', tipo: 'CADERNO', paginas: 32 }, { nome: 'Marcador' }] }, pre);
    expect(ficha.elements.map((e) => e.nome)).toEqual(['Miolo', 'Marcador']);
    expect(ficha.tiragem).toBe(1000);
    // outro operador não mexe na ficha de OP que não é dele
    await expect(checklists.salvarFicha(ck.id, { tiragem: 1 }, pre2)).rejects.toThrow(ConflictException);

    await checklists.concluir(ck.id, { respostas: respostas('OK') }, pre);
    const rodada = await prisma.rodada.findFirstOrThrow({ where: { checklistId: ck.id } });
    expect((rodada.fichaSnapshot as { elements: { nome: string }[] }).elements.map((e) => e.nome)).toEqual(['Miolo', 'Marcador']);
    // depois de concluída, a ficha não é mais editável
    await expect(checklists.salvarFicha(ck.id, { tiragem: 2 }, pre)).rejects.toThrow(BadRequestException);
  });

  it('"Problemas no arquivo" na ficha abre pendência mesmo com a conferência toda OK', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { problemasArquivo: 'fonte não incorporada na capa' }, pre);
    await checklists.concluir(ck.id, { respostas: respostas('OK') }, pre);
    const pend = await pendenciaDe(ck.id);
    expect(pend).toMatchObject({ status: 'ABERTA', setorAtualId: c.pcp.id });
    expect(pend.motivo).toBe('Problemas no arquivo: fonte não incorporada na capa');
  });

  it('excluir OP apaga tudo dela (rodadas, ficha, pendência com tramitação)', async () => {
    const ck = await opConferida('PROBLEMA');
    await pendencias.executar((await pendenciaDe(ck.id)).id, c.acoes.comercial.id, {}, pcp);
    const gestor = await createUser(Role.GESTOR);
    await checklists.excluir(ck.id, gestor);
    expect(await prisma.checklist.count({ where: { id: ck.id } })).toBe(0);
    expect(await prisma.pendencia.count()).toBe(0);
    expect(await prisma.rodada.count()).toBe(0);
  });

  it('prints colados na OP: qualquer setor anexa e vê; só quem enviou ou Admin/Gestor remove; somem com a OP', async () => {
    const ck = await opConferida('OK');
    // PNG 1×1
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const img = await imagens.adicionar(ck.id, { base64: png, legenda: ' Verniz localizado ', elemento: 'Capa' }, pre);
    expect(img).toMatchObject({ legenda: 'Verniz localizado', elemento: 'Capa', mime: 'image/png', enviadaPor: { id: pre.id } });
    await imagens.adicionar(ck.id, { base64: png.split(',')[1] }, pcp);
    expect((await imagens.listar(ck.id)).map((i) => i.enviadaPor.id)).toEqual([pre.id, pcp.id]);
    expect((await imagens.arquivo(ck.id, img.id)).mime).toBe('image/png');

    // o tipo vem dos bytes: texto disfarçado de imagem é recusado
    await expect(imagens.adicionar(ck.id, { base64: Buffer.from('<script>').toString('base64') }, pre)).rejects.toThrow(BadRequestException);
    // outro setor não apaga print alheio; gestor pode
    await expect(imagens.remover(ck.id, img.id, pcp)).rejects.toThrow(ForbiddenException);
    await imagens.remover(ck.id, img.id, await createUser(Role.GESTOR));
    expect(await prisma.imagemChecklist.count()).toBe(1);

    await checklists.excluir(ck.id, await createUser(Role.ADMIN));
    expect(await prisma.imagemChecklist.count()).toBe(0);
  });

  it('orçado: lê o M3Job{OP}.jdf da pasta do Metrics e guarda a cópia na OP', async () => {
    const pasta = await fs.mkdtemp(path.join(os.tmpdir(), 'jdf-'));
    process.env.JDF_DIR = pasta;
    try {
      const ck = await checklists.criar({ referencia: 't10001', clientId: c.cliente.id, enderecoRede: '\\\\srv\\x' }, recepcao);
      expect((await orcado.obter(ck.id)).orcado).toBeNull();
      // ainda não existe no Metrics
      await expect(orcado.buscar(ck.id, pre)).rejects.toThrow(NotFoundException);

      await fs.writeFile(path.join(pasta, 'M3JobT10001.jdf'), jdfExemplo('T10001'));
      const lido = await orcado.buscar(ck.id, pre);
      expect(lido.orcado.partes.map((p) => `${p.nome} ${p.paginas}p`)).toEqual(['Capa 4p', 'Miolo 32p', 'Guarda 8p']);
      expect((await orcado.obter(ck.id)).orcado?.tiragem).toBe(1000);

      // a pasta de Configurações › Geral vale mais que o .env
      const outra = await fs.mkdtemp(path.join(os.tmpdir(), 'jdf-'));
      await prisma.appSettings.create({ data: { id: 1, jdfDir: outra } });
      expect((await orcado.obter(ck.id)).pasta).toBe(outra);
      await expect(orcado.buscar(ck.id, pre)).rejects.toThrow(NotFoundException);
      await prisma.appSettings.update({ where: { id: 1 }, data: { jdfDir: null } });
      await fs.rm(outra, { recursive: true, force: true });

      // arquivo de outra OP com o nome trocado: não aceita
      await fs.writeFile(path.join(pasta, 'M3JobT10001.jdf'), jdfExemplo('T99999'));
      await expect(orcado.buscar(ck.id, pre)).rejects.toThrow(/é da OP T99999/);

      // nº de OP que não forma nome de arquivo seguro
      const estranha = await checklists.criar({ referencia: '..\\x', clientId: c.cliente.id, enderecoRede: '\\\\srv\\x' }, recepcao);
      await expect(orcado.buscar(estranha.id, pre)).rejects.toThrow(BadRequestException);
    } finally {
      delete process.env.JDF_DIR;
      await fs.rm(pasta, { recursive: true, force: true });
    }
  });

  it('corrigir checklist concluído: regrava ficha e respostas sem mexer no fluxo e registra o motivo', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    await checklists.salvarFicha(ck.id, { paginasTotal: 30, elements: [{ nome: 'Miolo', tipo: 'CADERNO', paginas: 30 }] }, pre);
    // em aberto: corrige pelo preenchimento, não por aqui
    await expect(checklists.corrigir(ck.id, { ficha: {}, respostas: [], motivo: 'teste' }, pre)).rejects.toThrow(ConflictException);
    await checklists.concluir(ck.id, { respostas: respostas('PROBLEMA') }, pre);
    const antes = await pendenciaDe(ck.id);

    const ficha = { paginasTotal: 32, elements: [{ nome: 'Miolo', tipo: 'CADERNO' as const, paginas: 32 }, { nome: 'Capa' }] };
    // outro setor não corrige a ficha da pré
    await expect(checklists.corrigir(ck.id, { ficha, respostas: respostas('OK'), motivo: 'contei errado' }, com)).rejects.toThrow(ForbiddenException);
    // sem motivo útil é barrado no DTO; sem mudança nenhuma, aqui
    await expect(checklists.corrigir(ck.id, { ficha: { paginasTotal: 30, elements: [{ nome: 'Miolo', tipo: 'CADERNO', paginas: 30 }] }, respostas: respostas('PROBLEMA'), motivo: 'nada' }, pre)).rejects.toThrow(/Nada foi alterado/);

    // colega do mesmo setor corrige
    await checklists.corrigir(ck.id, { ficha, respostas: respostas('OK'), motivo: 'contei errado as páginas' }, pre2);
    const rodada = await prisma.rodada.findFirstOrThrow({ where: { checklistId: ck.id }, include: { respostas: true } });
    expect(rodada.respostas.find((r) => r.itemId === c.itens.paginas.id)).toMatchObject({ valor: 'OK', problema: false });
    expect((rodada.fichaSnapshot as { paginasTotal: number; elements: { nome: string }[] }).paginasTotal).toBe(32);
    expect((rodada.fichaSnapshot as { elements: { nome: string }[] }).elements.map((e) => e.nome)).toEqual(['Miolo', 'Capa']);

    // fluxo intacto; a correção aparece na linha do tempo
    const depois = await pendenciaDe(ck.id);
    expect({ setor: depois.setorAtualId, status: depois.status }).toEqual({ setor: antes.setorAtualId, status: antes.status });
    const t = await prisma.tramitacao.findFirstOrThrow({ where: { pendenciaId: depois.id, descricao: { startsWith: 'Checklist corrigido' } } });
    expect(t.comentario).toBe('contei errado as páginas');
    expect((t.dados as { alterado: string }).alterado).toBe(`Total de páginas, Elemento Miolo, Elemento Capa incluído, ${c.itens.paginas.rotulo}`);

    // histórico: o que estava antes não se perde (campo, antes, depois + ficha inteira de antes)
    const [h1] = await prisma.correcaoChecklist.findMany({ where: { checklistId: ck.id } });
    expect({ autor: h1.autorNome, motivo: h1.motivo, rodada: h1.rodadaNumero }).toEqual({ autor: pre2.name, motivo: 'contei errado as páginas', rodada: 1 });
    expect(h1.mudancas).toEqual([
      { campo: 'Total de páginas', de: '30', para: '32' },
      { campo: 'Elemento Miolo — páginas', de: '30', para: '32' },
      { campo: 'Elemento Capa', de: '—', para: 'incluído (Folha)' },
      { campo: `Conferência — ${c.itens.paginas.rotulo}`, de: 'Problema', para: 'OK' },
    ]);
    expect((h1.fichaAntes as { paginasTotal: number }).paginasTotal).toBe(30);
    expect((h1.respostasAntes as { itemId: string; valor: string }[]).find((r) => r.itemId === c.itens.paginas.id)?.valor).toBe('PROBLEMA');

    // aprovada: o operador do setor ainda corrige (outro setor não); fica no histórico
    await pendencias.executar(depois.id, c.acoes.aceitar.id, {}, pcp);
    await expect(checklists.corrigir(ck.id, { ficha: { paginasTotal: 33 }, respostas: [], motivo: 'mais uma' }, com)).rejects.toThrow(ForbiddenException);
    const detalhe = await checklists.corrigir(ck.id, { ficha: { paginasTotal: 33 }, respostas: [], motivo: 'arquivo novo REV1' }, pre);
    expect((await prisma.fichaTecnica.findFirstOrThrow({ where: { checklistId: ck.id } })).paginasTotal).toBe(33);
    expect(detalhe.correcoes.map((h) => [h.motivo, h.mudancas])).toEqual([
      ['arquivo novo REV1', [{ campo: 'Total de páginas', de: '32', para: '33' }]],
      ['contei errado as páginas', h1.mudancas],
    ]);
  });

  it('elemento guarda formato aberto próprio (vazio = herda o da ficha)', async () => {
    const ck = await abrirOp();
    await checklists.assumir(ck.id, pre);
    const ficha = await checklists.salvarFicha(
      ck.id,
      { formatoAbertoLarg: 420, formatoAbertoAlt: 297, elements: [{ nome: 'Capa', abertoLarguraMm: 452, abertoAlturaMm: 310 }, { nome: 'Miolo', tipo: 'CADERNO' }] },
      pre,
    );
    expect(ficha.elements.map((e) => [e.nome, e.abertoLarguraMm, e.abertoAlturaMm])).toEqual([
      ['Capa', 452, 310],
      ['Miolo', null, null],
    ]);
    expect(diferencasFicha(ficha, { ...ficha, elements: [{ ...ficha.elements[0], abertoLarguraMm: 460 }, ficha.elements[1]] })).toEqual(['Elemento Capa']);
  });

  it('endereço de rede em branco: monta com a pasta-base de Configurações › Geral + nº da OP', async () => {
    await expect(checklists.criar({ referencia: 'P26657', clientId: c.cliente.id }, recepcao)).rejects.toThrow(/pasta-base/);
    await prisma.appSettings.create({ data: { id: 1, pastaTrabalhos: '\\\\servidor-teste-inexistente\\Volume\\Jobs' } });
    const ck = await checklists.criar({ referencia: 'P26657', clientId: c.cliente.id }, recepcao);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).enderecoRede).toBe('\\\\servidor-teste-inexistente\\Volume\\Jobs\\P26657');
  });

  it('recepção define o que realizar (Banco Mestre "Serviços / Provas"); quem abriu ou gestão ajusta depois', async () => {
    const servicos = await prisma.masterDataItem.findMany({ where: { category: 'SERVICO', name: { in: ['Prova Epson', 'Aprovação virtual (InSite)'] } } });
    expect(servicos).toHaveLength(2);
    const ids = servicos.map((s) => s.id);
    const ck = await checklists.criar({ referencia: 'R30001', clientId: c.cliente.id, enderecoRede: '\\\\srv\\x', servicosIds: [...ids, ids[0]] }, recepcao);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).servicosIds.sort()).toEqual([...ids].sort());

    // item de outra categoria não vale
    const cor = await prisma.masterDataItem.findFirstOrThrow({ where: { category: 'COR' } });
    await expect(checklists.criar({ referencia: 'R30002', clientId: c.cliente.id, enderecoRede: '\\\\srv\\x', servicosIds: [cor.id] }, recepcao)).rejects.toThrow(BadRequestException);

    await expect(checklists.alterarServicos(ck.id, [ids[0]], pre)).rejects.toThrow(ForbiddenException);
    const depois = await checklists.alterarServicos(ck.id, [ids[0]], recepcao);
    expect(depois.servicosIds).toEqual([ids[0]]);
  });

  it('excluir checklist (modelo) com OPs exige confirmação e então exclui junto', async () => {
    await opConferida('PROBLEMA');
    const admin = await createUser(Role.ADMIN);
    expect((await modelos.findAll()).find((m) => m.id === c.modelo.id)?.totalOps).toBe(1);
    await expect(modelos.remove(c.modelo.id, admin)).rejects.toThrow(/1 OP/);
    await modelos.remove(c.modelo.id, admin, true);
    expect(await prisma.modelo.count({ where: { id: c.modelo.id } })).toBe(0);
    expect(await prisma.checklist.count()).toBe(0);
  });

  it('Comercial devolve ao PCP com condição (lista de opções obrigatória)', async () => {
    const ck = await opConferida('OK');
    const pend = await pendenciaDe(ck.id);
    await pendencias.executar(pend.id, c.acoes.comercial.id, {}, pcp);
    await expect(pendencias.executar(pend.id, c.acoes.devolverPcp.id, {}, com)).rejects.toThrow(/Condição/);
    await expect(pendencias.executar(pend.id, c.acoes.devolverPcp.id, { dados: { condicao: 'Qualquer coisa' } }, com)).rejects.toThrow(/opções/);
    await pendencias.executar(pend.id, c.acoes.devolverPcp.id, { dados: { condicao: 'Alterou orçamento', orcamentoNumero: 'ORC-9' } }, com);
    expect(await pendenciaDe(ck.id)).toMatchObject({ setorAtualId: c.pcp.id, status: 'ABERTA' });
    const ultima = await prisma.tramitacao.findFirstOrThrow({ where: { pendenciaId: pend.id }, orderBy: { criadaEm: 'desc' } });
    expect(ultima.dados).toEqual({ condicao: 'Alterou orçamento', orcamentoNumero: 'ORC-9' });
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: ck.id } })).orcamentoNumero).toBe('ORC-9');
  });

  it('checklist pode ser só a ficha técnica (sem itens de conferência)', async () => {
    const admin = await createUser(Role.ADMIN);
    const m = await modelos.create({ nome: 'Só ficha', setorPreenchimentoId: c.pre.id, setorPendenciaId: c.pcp.id, itens: [] }, admin);
    expect(m.versaoAtual.itens).toEqual([]);
  });

  it('editar itens de um checklist já usado cria versão nova; o já preenchido não muda', async () => {
    const ck = await opConferida('OK');
    const admin = await createUser(Role.ADMIN);
    const atualizado = await modelos.update(c.modelo.id, { itens: [{ rotulo: 'Item novo', tipo: 'BOOLEAN' }] }, admin);
    expect(atualizado.versaoAtual.numero).toBe(2);
    const antigo = await checklists.detalhe(ck.id, admin);
    expect(antigo.versao.numero).toBe(1);
    expect(antigo.versao.itens.map((i) => i.rotulo)).toContain('Sangria');
  });
});
