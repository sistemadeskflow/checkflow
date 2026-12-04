/** Box "Preflight do arquivo" — erros/avisos importados do PitStop e do Preflight+ (ver API dominio/preflight). */
export type Gravidade = 'ERRO' | 'AVISO' | 'INFO' | 'CORRECAO';

export interface OcorrenciaPreflight {
  gravidade: Gravidade;
  texto: string;
  vezes: number | null;
  paginas: string | null;
}

export interface PreflightDoArquivo {
  fonte: 'PITSTOP' | 'PREFLIGHT';
  nome: string;
  medidoEm: string | null;
  ocorrencias: OcorrenciaPreflight[];
}

export interface PreflightDaOp {
  preflight: { pasta: string; arquivos: PreflightDoArquivo[]; erros: string[] } | null;
  lidoEm: string | null;
}

export const GRAVIDADE: Record<Gravidade, { rotulo: string; plural: string; icone: string; cor: string; fundo: string }> = {
  ERRO: { rotulo: 'Erro', plural: 'erros', icone: 'ri-close-circle-fill', cor: 'var(--c-err)', fundo: 'var(--c-err-dim)' },
  AVISO: { rotulo: 'Aviso', plural: 'avisos', icone: 'ri-error-warning-fill', cor: 'var(--c-warn)', fundo: 'var(--c-warn-dim)' },
  INFO: { rotulo: 'Informação', plural: 'informações', icone: 'ri-information-line', cor: 'var(--text-3)', fundo: 'var(--bg-2)' },
  CORRECAO: { rotulo: 'Corrigido', plural: 'correções', icone: 'ri-tools-line', cor: 'var(--accent)', fundo: 'var(--accent-dim)' },
};

export const contar = (arquivos: PreflightDoArquivo[], g: Gravidade) =>
  arquivos.reduce((s, a) => s + a.ocorrencias.filter((o) => o.gravidade === g).length, 0);

/** Uma linha por ocorrência: "Texto (2x, pág. 24,36)". */
export const descrever = (o: OcorrenciaPreflight) => {
  const extra = [o.vezes ? `${o.vezes}x` : null, o.paginas ? `pág. ${o.paginas}` : null].filter(Boolean).join(', ');
  return extra ? `${o.texto} (${extra})` : o.texto;
};

/** Texto para "Problemas no arquivo": os erros (e, se pedido, os avisos) por arquivo. */
export function textoProblemas(arquivos: PreflightDoArquivo[], comAvisos: boolean): string {
  return arquivos
    .map((a) => ({ a, itens: a.ocorrencias.filter((o) => o.gravidade === 'ERRO' || (comAvisos && o.gravidade === 'AVISO')) }))
    .filter(({ itens }) => itens.length)
    .map(({ a, itens }) => `${a.nome}: ${itens.map(descrever).join('; ')}`)
    .join('\n');
}
