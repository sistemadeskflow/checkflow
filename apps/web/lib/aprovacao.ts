/** Aprovação do cliente (substitui a ficha técnica impressa assinada). */

export type ResultadoAprovacao = 'APROVADO' | 'APROVADO_RESSALVA' | 'REPROVADO';
export type MeioAprovacao = 'INSITE' | 'PROVA_COR' | 'PROVA_MONTADA' | 'PROTOTIPO' | 'EMAIL' | 'WHATSAPP' | 'TELEFONE' | 'PESSOALMENTE' | 'OUTRO';
/** mesma regra da API (situacaoAprovacao) */
export type EstadoAprovacao = 'SEM_APROVACAO' | ResultadoAprovacao | 'NOVA_REV';

export interface AprovacaoCliente {
  id: string;
  resultado: ResultadoAprovacao;
  meio: MeioAprovacao;
  aprovadoEm: string;
  aprovadorNome: string;
  revisao: number;
  observacao: string | null;
  registradoEm: string;
  registradoPor: { id: string; name: string };
  desfeitaEm: string | null;
  desfeitaPorNome: string | null;
  motivoDesfeita: string | null;
  imagens: { id: string; legenda: string }[];
}

export interface AprovacoesDaOp {
  revisaoAtual: number;
  estado: EstadoAprovacao;
  vigenteId: string | null;
  /** quem executa num setor liberado em Configurações › Setores, ou a gestão */
  podeRegistrar: boolean;
  aprovacoes: AprovacaoCliente[];
}

/** o que vem nas listas (quadro, lista de OPs): último registro válido e REV atual */
export interface ResumoAprovacao {
  aprovacoes?: { resultado: ResultadoAprovacao; revisao: number; aprovadoEm: string; meio: MeioAprovacao; aprovadorNome: string }[];
  alteracoes?: { numero: number }[];
}

export const RESULTADO: Record<ResultadoAprovacao, { rotulo: string; icone: string; cor: string }> = {
  APROVADO: { rotulo: 'Aprovado', icone: 'ri-checkbox-circle-fill', cor: 'var(--c-success)' },
  APROVADO_RESSALVA: { rotulo: 'Aprovado com ressalva', icone: 'ri-checkbox-circle-line', cor: 'var(--c-warn)' },
  REPROVADO: { rotulo: 'Reprovado — pediu alteração', icone: 'ri-close-circle-fill', cor: 'var(--c-err)' },
};

export const MEIO: Record<MeioAprovacao, { rotulo: string; icone: string }> = {
  INSITE: { rotulo: 'InSite', icone: 'ri-global-line' },
  PROVA_COR: { rotulo: 'Prova de cor', icone: 'ri-palette-line' },
  PROVA_MONTADA: { rotulo: 'Prova montada', icone: 'ri-book-2-line' },
  PROTOTIPO: { rotulo: 'Protótipo', icone: 'ri-box-3-line' },
  EMAIL: { rotulo: 'E-mail', icone: 'ri-mail-line' },
  WHATSAPP: { rotulo: 'WhatsApp', icone: 'ri-whatsapp-line' },
  TELEFONE: { rotulo: 'Telefone', icone: 'ri-phone-line' },
  PESSOALMENTE: { rotulo: 'Pessoalmente', icone: 'ri-user-voice-line' },
  OUTRO: { rotulo: 'Outro', icone: 'ri-more-line' },
};

export const ESTADO: Record<EstadoAprovacao, { rotulo: string; icone: string; cor: string }> = {
  SEM_APROVACAO: { rotulo: 'Aguardando aprovação do cliente', icone: 'ri-time-line', cor: 'var(--text-3)' },
  APROVADO: { rotulo: 'Aprovado pelo cliente', icone: 'ri-checkbox-circle-fill', cor: 'var(--c-success)' },
  APROVADO_RESSALVA: { rotulo: 'Aprovado com ressalva', icone: 'ri-checkbox-circle-line', cor: 'var(--c-warn)' },
  REPROVADO: { rotulo: 'Cliente pediu alteração', icone: 'ri-close-circle-fill', cor: 'var(--c-err)' },
  NOVA_REV: { rotulo: 'Nova versão — aguardando aprovação', icone: 'ri-refresh-line', cor: 'var(--c-warn)' },
};

export const nomeVersao = (revisao: number) => (revisao ? `REV ${revisao}` : 'arquivo original');

export function situacaoAprovacao(ultima: { resultado: ResultadoAprovacao; revisao: number } | null | undefined, revisaoAtual: number): EstadoAprovacao {
  if (!ultima) return 'SEM_APROVACAO';
  if (ultima.revisao < revisaoAtual) return 'NOVA_REV';
  return ultima.resultado;
}

/** situação a partir do que vem nas listas */
export function estadoDoResumo(r: ResumoAprovacao): EstadoAprovacao {
  return situacaoAprovacao(r.aprovacoes?.[0], r.alteracoes?.[0]?.numero ?? 0);
}
