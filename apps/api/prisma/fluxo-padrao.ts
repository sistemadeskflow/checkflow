import { EfeitoAcao, PrismaClient, StatusPendencia } from '@prisma/client';

/**
 * Fluxo padrão entre setores (todo checklist concluído vai para o PCP conferir com o
 * orçamento no ERP):
 *   PCP        → aprovar · reenviar para conferência da Pré · enviar ao Comercial · cancelar
 *   Comercial  → encaminhar ao Orçamento · devolver ao PCP com condição · virá novo arquivo
 *   Orçamento  → devolver ao Comercial (com o orçamento revisado)
 *   Pré        → arquivo recebido (quando aguardando arquivo)
 * É cadastro: depois de criado, ajuste em Configurações › Fluxo entre setores.
 */
export async function criarFluxoPadrao(
  prisma: PrismaClient,
  s: { pre: string; pcp: string; com: string; orc: string },
) {
  const { ABERTA, AGUARDANDO_ARQUIVO } = StatusPendencia;
  const orcamento = [
    { chave: 'orcamentoNumero', rotulo: 'Nº do orçamento revisado', tipo: 'texto', obrigatorio: false },
    { chave: 'orcamentoValor', rotulo: 'Novo valor (R$)', tipo: 'numero', obrigatorio: false },
  ];
  await prisma.acaoFluxo.createMany({
    data: [
      // PCP confere o checklist com o orçamento no ERP
      { nome: 'Conferido com o orçamento — aprovar', setorOrigemId: s.pcp, statusOrigem: [ABERTA], efeito: EfeitoAcao.ACEITAR_DIVERGENCIA, ordem: 1, cor: 'accent' },
      { nome: 'Reenviar para conferência da Pré-impressão', setorOrigemId: s.pcp, statusOrigem: [ABERTA], setorDestinoId: s.pre, efeito: EfeitoAcao.REABRIR_CHECKLIST, exigeComentario: true, ordem: 2, cor: 'warn' },
      { nome: 'Enviar ao Comercial', setorOrigemId: s.pcp, statusOrigem: [ABERTA], setorDestinoId: s.com, efeito: EfeitoAcao.ENCAMINHAR, exigeComentario: true, ordem: 3, cor: 'accent' },
      { nome: 'Cancelar OP', setorOrigemId: s.pcp, statusOrigem: [ABERTA], efeito: EfeitoAcao.CANCELAR, exigeComentario: true, ordem: 9, cor: 'err' },
      // Comercial
      { nome: 'Encaminhar ao Orçamento', setorOrigemId: s.com, statusOrigem: [ABERTA], setorDestinoId: s.orc, efeito: EfeitoAcao.ENCAMINHAR, exigeComentario: true, ordem: 1, cor: 'accent' },
      {
        nome: 'Devolver ao PCP',
        setorOrigemId: s.com,
        statusOrigem: [ABERTA],
        setorDestinoId: s.pcp,
        efeito: EfeitoAcao.ALTERAR_ORCAMENTO,
        campos: [
          { chave: 'condicao', rotulo: 'Condição', tipo: 'selecao', obrigatorio: true, opcoes: ['Alterou orçamento', 'Cliente aprovou como está', 'Seguir com o arquivo', 'Outra (ver comentário)'] },
          ...orcamento,
        ],
        ordem: 2,
        cor: 'warn',
      },
      { nome: 'Virá novo arquivo', setorOrigemId: s.com, statusOrigem: [ABERTA], setorDestinoId: s.pre, efeito: EfeitoAcao.AGUARDAR_ARQUIVO, ordem: 3, cor: 'neutral' },
      // Orçamento
      {
        nome: 'Devolver ao Comercial',
        setorOrigemId: s.orc,
        statusOrigem: [ABERTA],
        setorDestinoId: s.com,
        efeito: EfeitoAcao.ALTERAR_ORCAMENTO,
        campos: [
          { chave: 'condicao', rotulo: 'Condição', tipo: 'selecao', obrigatorio: true, opcoes: ['Orçamento alterado', 'Orçamento mantido'] },
          ...orcamento,
        ],
        ordem: 1,
        cor: 'accent',
      },
      // Pré-impressão aguardando o cliente
      {
        nome: 'Arquivo recebido',
        setorOrigemId: s.pre,
        statusOrigem: [AGUARDANDO_ARQUIVO],
        setorDestinoId: s.pre,
        efeito: EfeitoAcao.REABRIR_CHECKLIST,
        campos: [{ chave: 'arquivo', rotulo: 'Arquivo recebido (nome ou caminho)', tipo: 'texto', obrigatorio: true }],
        ordem: 1,
        cor: 'accent',
      },
    ],
  });
}
