/**
 * Dados iniciais de uma instalação nova — idempotente (pode rodar de novo sem duplicar).
 * Setores, usuários de exemplo (senha 123456 — TROQUE em produção), o Check-List
 * Pré-Impressão (formato Deskflow), um cliente exemplo e o fluxo Pré-impressão ⇄ PCP ⇄ Comercial.
 */
import { PrismaClient, Role, TipoItem } from '@prisma/client';
import { criarFluxoPadrao } from './fluxo-padrao';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function setor(name: string, order: number) {
  return prisma.sector.upsert({ where: { name }, update: {}, create: { name, order } });
}

async function usuario(name: string, email: string, role: Role, sectorId: string | null, jobTitle: string) {
  const passwordHash = await bcrypt.hash('123456', 10);
  return prisma.user.upsert({ where: { email }, update: {}, create: { name, email, role, sectorId, jobTitle, passwordHash } });
}

async function main() {
  const rec = await setor('Recepção', 0);
  const pre = await setor('Pré-impressão', 1);
  const pcp = await setor('PCP', 2);
  const com = await setor('Comercial', 3);
  const orc = await setor('Orçamento', 4);

  await usuario('Administrador', 'admin@checklist.local', Role.ADMIN, null, 'Administrador');
  await usuario('Gestor', 'gestor@checklist.local', Role.GESTOR, null, 'Gestor de produção');
  await usuario('Recepção', 'recepcao@checklist.local', Role.USUARIO, rec.id, 'Recepcionista');
  await usuario('Pré-impressão', 'preimpressao@checklist.local', Role.USUARIO, pre.id, 'Operador pré-impressão');
  await usuario('PCP', 'pcp@checklist.local', Role.USUARIO, pcp.id, 'PCP');
  await usuario('Comercial', 'comercial@checklist.local', Role.USUARIO, com.id, 'Comercial');
  await usuario('Orçamento', 'orcamento@checklist.local', Role.USUARIO, orc.id, 'Orçamentista');

  const nomeModelo = 'Check-List Pré-Impressão';
  if (!(await prisma.modelo.findUnique({ where: { nome: nomeModelo } }))) {
    const secaoOrc = { secao: 'Arquivo × orçamento', icone: 'ri-file-search-line' };
    const tec = { secao: 'Conferência técnica', icone: 'ri-tools-line' };
    await prisma.modelo.create({
      data: {
        nome: nomeModelo,
        descricao: 'Conferência do arquivo recebido contra o que foi orçado.',
        setorPreenchimentoId: pre.id,
        setorPendenciaId: pcp.id,
        versoes: {
          create: {
            numero: 1,
            itens: {
              create: [
                { ...secaoOrc, rotulo: 'Formato final confere com o orçado', tipo: TipoItem.STATUS, ordem: 1 },
                { ...secaoOrc, rotulo: 'Nº de páginas confere com o orçado', tipo: TipoItem.STATUS, ordem: 2 },
                { ...secaoOrc, rotulo: 'Cores (frente × verso) conferem', tipo: TipoItem.STATUS, ordem: 3 },
                { ...secaoOrc, rotulo: 'Papel confere', tipo: TipoItem.STATUS, ordem: 4 },
                { ...tec, rotulo: 'Sangria', tipo: TipoItem.STATUS, ordem: 5 },
                { ...tec, rotulo: 'Resolução das imagens', tipo: TipoItem.STATUS, ordem: 6 },
                { ...tec, rotulo: 'Fontes incorporadas / convertidas', tipo: TipoItem.STATUS, ordem: 7 },
                { ...tec, rotulo: 'Perfil de cor CMYK', tipo: TipoItem.STATUS, ordem: 8 },
                { rotulo: 'Prova impressa solicitada', tipo: TipoItem.BOOLEAN, ordem: 9 },
                { rotulo: 'Observações', tipo: TipoItem.TEXT, ordem: 10 },
              ],
            },
          },
        },
      },
    });
  }

  await prisma.client.upsert({
    where: { name: 'Cliente Exemplo' },
    update: {},
    create: { name: 'Cliente Exemplo', contacts: { create: [{ name: 'Contato Exemplo', role: 'Aprovação de arte', phone: '48999990000', isPrimary: true }] } },
  });

  if ((await prisma.acaoFluxo.count()) === 0) {
    await criarFluxoPadrao(prisma, { pre: pre.id, pcp: pcp.id, com: com.id, orc: orc.id });
  }

  console.log('Seed aplicado: setores, usuários (senha 123456), checklist, cliente exemplo e fluxo padrão.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
