import { NivelAcessoSetor, PrismaClient, Role, TipoItem } from '@prisma/client';
import type { AuthenticatedUser } from '../modules/auth/types/authenticated-user.type';

export const prisma = new PrismaClient();

/** Limpa todas as tabelas (ordem segura por FK). */
export async function cleanDatabase() {
  await prisma.appSettings.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.tramitacao.deleteMany();
  await prisma.pendencia.deleteMany();
  await prisma.resposta.deleteMany();
  await prisma.rodada.deleteMany();
  await prisma.valorOrcado.deleteMany();
  await prisma.elementoFicha.deleteMany();
  await prisma.fichaTecnica.deleteMany();
  await prisma.imagemChecklist.deleteMany();
  await prisma.checklist.deleteMany();
  await prisma.clientContact.deleteMany();
  await prisma.client.deleteMany();
  await prisma.acaoFluxo.deleteMany();
  await prisma.modelo.deleteMany();
  await prisma.acessoSetor.deleteMany();
  await prisma.user.deleteMany();
  await prisma.sector.deleteMany();
}

const sufixo = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export async function createSector(name = `Setor ${sufixo()}`) {
  return prisma.sector.create({ data: { name } });
}

export async function createUser(role: Role = Role.USUARIO, sectorId: string | null = null): Promise<AuthenticatedUser> {
  const u = await prisma.user.create({
    data: { name: `Usuário ${role} ${sufixo()}`, email: `${sufixo()}@teste.com`, passwordHash: 'x', role, sectorId },
  });
  return { id: u.id, name: u.name, email: u.email, role: u.role, sectorId: u.sectorId };
}

export async function darAcesso(userId: string, sectorId: string, nivel: NivelAcessoSetor) {
  return prisma.acessoSetor.create({ data: { userId, sectorId, nivel } });
}

/** Cenário do fluxo padrão: recepção + 3 setores, cliente, modelo no formato Deskflow
 * (2 itens OK/Problema/N-A, 1 Sim/Não, 1 Texto) e as ações entre setores. */
export async function cenarioFluxo() {
  const rec = await createSector(`Recepção ${sufixo()}`);
  const pre = await createSector(`Pré ${sufixo()}`);
  const pcp = await createSector(`PCP ${sufixo()}`);
  const com = await createSector(`Comercial ${sufixo()}`);
  // como no banco real: Recepção e Pré falam com o cliente (avisam e registram a aprovação)
  await prisma.sector.updateMany({ where: { id: { in: [rec.id, pre.id] } }, data: { registraAprovacao: true, avisaCliente: true, marcaServicos: true, gerenciaArquivos: true } });
  const cliente = await prisma.client.create({
    data: { name: `Cliente ${sufixo()}`, contacts: { create: [{ name: 'Fulano', phone: '48999990000', isPrimary: true }] } },
  });
  const modelo = await prisma.modelo.create({
    data: {
      nome: `Modelo ${sufixo()}`,
      setorPreenchimentoId: pre.id,
      setorPendenciaId: pcp.id,
      versoes: {
        create: {
          numero: 1,
          itens: {
            create: [
              { rotulo: 'Nº de páginas confere com o orçado', tipo: TipoItem.STATUS, secao: 'Orçamento', ordem: 1 },
              { rotulo: 'Sangria', tipo: TipoItem.STATUS, secao: 'Técnico', ordem: 2 },
              { rotulo: 'Prova impressa', tipo: TipoItem.BOOLEAN, ordem: 3 },
              { rotulo: 'Observações', tipo: TipoItem.TEXT, ordem: 4 },
            ],
          },
        },
      },
    },
    include: { versoes: { include: { itens: { orderBy: { ordem: 'asc' } } } } },
  });
  const [paginas, sangria, prova, obs] = modelo.versoes[0].itens;
  const acao = (data: Parameters<typeof prisma.acaoFluxo.create>[0]['data']) => prisma.acaoFluxo.create({ data });
  const acoes = {
    revisao: await acao({ nome: 'Pedir revisão', setorOrigemId: pcp.id, statusOrigem: ['ABERTA'], setorDestinoId: pre.id, efeito: 'REABRIR_CHECKLIST', exigeComentario: true }),
    comercial: await acao({ nome: 'Encaminhar ao Comercial', setorOrigemId: pcp.id, statusOrigem: ['ABERTA'], setorDestinoId: com.id, efeito: 'ENCAMINHAR' }),
    liberar: await acao({ nome: 'Liberar', setorOrigemId: pcp.id, statusOrigem: ['ABERTA'], efeito: 'RESOLVER' }),
    aceitar: await acao({ nome: 'Aceitar divergência', setorOrigemId: pcp.id, statusOrigem: ['ABERTA'], efeito: 'ACEITAR_DIVERGENCIA' }),
    novoArquivo: await acao({ nome: 'Virá novo arquivo', setorOrigemId: com.id, statusOrigem: ['ABERTA'], setorDestinoId: pre.id, efeito: 'AGUARDAR_ARQUIVO' }),
    alterarOrcamento: await acao({
      nome: 'Seguir — alterar orçamento',
      setorOrigemId: com.id,
      statusOrigem: ['ABERTA'],
      setorDestinoId: pcp.id,
      efeito: 'ALTERAR_ORCAMENTO',
      campos: [
        { chave: 'orcamentoNumero', rotulo: 'Nº orçamento', tipo: 'texto', obrigatorio: true },
        { chave: 'orcamentoValor', rotulo: 'Valor', tipo: 'numero', obrigatorio: false },
      ],
    }),
    devolverPcp: await acao({
      nome: 'Devolver ao PCP',
      setorOrigemId: com.id,
      statusOrigem: ['ABERTA'],
      setorDestinoId: pcp.id,
      efeito: 'ALTERAR_ORCAMENTO',
      campos: [
        { chave: 'condicao', rotulo: 'Condição', tipo: 'selecao', obrigatorio: true, opcoes: ['Alterou orçamento', 'Cliente aprovou como está'] },
        { chave: 'orcamentoNumero', rotulo: 'Nº orçamento', tipo: 'texto', obrigatorio: false },
      ],
    }),
    arquivoRecebido: await acao({
      nome: 'Arquivo recebido',
      setorOrigemId: pre.id,
      statusOrigem: ['AGUARDANDO_ARQUIVO'],
      setorDestinoId: pre.id,
      efeito: 'REABRIR_CHECKLIST',
      campos: [{ chave: 'arquivo', rotulo: 'Arquivo', tipo: 'texto', obrigatorio: true }],
    }),
  };
  return { rec, pre, pcp, com, cliente, modelo, itens: { paginas, sangria, prova, obs }, acoes };
}
