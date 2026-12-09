import type { PartePendencia, StatusPendencia } from '@prisma/client';

/**
 * Linha do tempo da OP: junta o que já fica registrado (rodadas, tramitações das pendências,
 * revisões, aprovações do cliente, correções e a auditoria) numa lista de eventos com data/hora
 * e quem fez, e calcula as ETAPAS — quanto tempo a OP ficou em cada lugar (fila, preenchimento,
 * pendência com um setor, aguardando o cliente, revisão…). Nada novo é gravado: é tudo derivado.
 */

export type TipoEvento =
  | 'OP'
  | 'RODADA'
  | 'PENDENCIA'
  | 'ALTERACAO'
  | 'APROVACAO'
  | 'CORRECAO'
  | 'RECADO'
  | 'REGISTRO';

export interface EventoLinha {
  em: Date;
  tipo: TipoEvento;
  titulo: string;
  detalhe?: string | null;
  autor?: string | null;
  setor?: string | null;
  parte?: PartePendencia;
}

export interface EtapaLinha {
  tipo: TipoEvento;
  /** o que estava acontecendo: "Na fila", "Preenchendo", "Pendência com o setor"… */
  titulo: string;
  setor: string | null;
  quem?: string | null;
  inicio: Date;
  /** null = ainda está nesta etapa */
  fim: Date | null;
  duracaoMs: number;
  parte?: PartePendencia;
}

export interface TempoPorSetor {
  setor: string;
  duracaoMs: number;
  etapas: number;
}

export interface LinhaTempo {
  inicio: Date | null;
  /** null = a OP ainda está andando */
  fim: Date | null;
  totalMs: number;
  eventos: EventoLinha[];
  etapas: EtapaLinha[];
  /** soma das etapas por setor — partes separadas correm em paralelo, então podem somar mais que o total */
  porSetor: TempoPorSetor[];
}

type Nome = string | null | undefined;

export interface DadosLinhaTempo {
  op: {
    criadoEm: Date;
    criadoPor: Nome;
    encerrada: boolean;
  } | null;
  rodadas: {
    numero: number;
    setor: string;
    motivo: string | null;
    iniciadaEm: Date;
    assumidaEm: Date | null;
    responsavel: Nome;
    concluidaEm: Date | null;
    concluidaPor: Nome;
  }[];
  pendencias: {
    parte: PartePendencia;
    motivo: string;
    encerradaEm: Date | null;
    tramitacoes: {
      criadaEm: Date;
      descricao: string;
      autorNome: string;
      setorDe: Nome;
      setorPara: Nome;
      statusPara: StatusPendencia;
      comentario: string | null;
    }[];
  }[];
  alteracoes: {
    numero: number;
    recebidaEm: Date;
    canal: string;
    registradaPor: Nome;
    observacao: string | null;
    itens: number;
    assumidaEm: Date | null;
    responsavel: Nome;
    concluidaEm: Date | null;
    concluidaPor: Nome;
    resultado: string | null;
    status: string;
    motivoEncerramento: string | null;
    atualizadaEm: Date;
  }[];
  aprovacoes: {
    resultado: string;
    meio: string;
    aprovadoEm: Date;
    aprovadorNome: string;
    revisao: number;
    observacao: string | null;
    registradoEm: Date;
    registradoPor: Nome;
    desfeitaEm: Date | null;
    desfeitaPorNome: Nome;
    motivoDesfeita: string | null;
  }[];
  correcoes: {
    criadaEm: Date;
    autorNome: string;
    motivo: string;
    rodadaNumero: number;
  }[];
  recados?: {
    criadoEm: Date;
    texto: string;
    autorNome: string;
    setorDe: Nome;
    setorPara: Nome;
    parte: PartePendencia;
    cienteEm: Date | null;
    cienteNome: Nome;
    resposta: string | null;
  }[];
  /** auditoria da OP (avisos ao cliente, serviços, orçado, preflight, imagens, exclusão…) */
  registros: {
    em: Date;
    acao: string;
    autor: string;
    snapshot: Record<string, unknown> | null;
  }[];
}

export const NOME_PARTE: Record<PartePendencia, string | undefined> = {
  GERAL: undefined,
  ARQUIVO: 'Arquivo',
  ESTRUTURA: 'Estrutura',
};

const ETAPA_PENDENCIA: Partial<Record<StatusPendencia, string>> = {
  ABERTA: 'Pendência com o setor',
  AGUARDANDO_ARQUIVO: 'Aguardando arquivo do cliente',
  // EM_REVISAO não vira etapa: a rodada aberta para refazer já mostra fila e preenchimento
};

const RESULTADO: Record<string, string> = {
  APROVADO: 'Cliente aprovou',
  APROVADO_RESSALVA: 'Cliente aprovou com ressalva',
  REPROVADO: 'Cliente reprovou',
};

const MEIO: Record<string, string> = {
  INSITE: 'InSite',
  PROVA_COR: 'prova de cor',
  PROVA_MONTADA: 'prova montada',
  PROTOTIPO: 'protótipo',
  EMAIL: 'e-mail',
  WHATSAPP: 'WhatsApp',
  TELEFONE: 'telefone',
  PESSOALMENTE: 'pessoalmente',
  OUTRO: 'outro meio',
  LINK: 'link',
};

/** Ações da auditoria que entram na linha do tempo (as outras já aparecem pelos próprios registros). */
const REGISTRO: Record<
  string,
  (s: Record<string, unknown>) => { titulo: string; detalhe?: string }
> = {
  CHECKLIST_CREATED: (s) => ({ titulo: 'OP aberta', detalhe: texto(s.name) }),
  CHECKLIST_DELETED: (s) => ({
    titulo: 'OP excluída',
    detalhe:
      texto(s.status) &&
      `estava ${STATUS_OP[texto(s.status)!] ?? texto(s.status)}`,
  }),
  CLIENT_NOTIFIED_EMAIL: (s) => ({
    titulo: 'Cliente avisado por e-mail',
    detalhe: texto(s.contact),
  }),
  CLIENT_NOTIFIED_WHATSAPP: (s) => ({
    titulo: 'Cliente avisado por WhatsApp',
    detalhe: texto(s.contact),
  }),
  SERVICOS_ALTERADOS: () => ({ titulo: 'Serviços alterados' }),
  ORCADO_JDF_LIDO: (s) => ({
    titulo: 'Orçado lido do Metrics',
    detalhe: texto(s.arquivo),
  }),
  PREFLIGHT_IMPORTADO: (s) => ({
    titulo: 'Preflight importado',
    detalhe: `${num(s.arquivos)} arquivo(s), ${num(s.erros)} erro(s), ${num(s.avisos)} aviso(s)`,
  }),
  SERVICO_REALIZADO: (s) => ({
    titulo: `${texto(s.name) ?? 'Serviço'} realizado`,
    detalhe: texto(s.note),
  }),
  SERVICO_DESMARCADO: (s) => ({
    titulo: `${texto(s.name) ?? 'Serviço'} desmarcado`,
    detalhe: texto(s.note),
  }),
  IMAGEM_ADICIONADA: (s) => ({
    titulo: 'Imagem anexada',
    detalhe: texto(s.legenda) ?? texto(s.elemento),
  }),
  IMAGEM_REMOVIDA: (s) => ({
    titulo: 'Imagem removida',
    detalhe: texto(s.legenda) ?? texto(s.elemento),
  }),
};
/** quando a OP já foi apagada só sobra a auditoria — aí entram também as que normalmente se repetem */
const REGISTRO_SO_AUDITORIA: typeof REGISTRO = {
  RODADA_CONCLUIDA: (s) => ({
    titulo: `${texto(s.name) ?? 'Rodada'} concluída`,
  }),
  CHECKLIST_CORRIGIDO: (s) => ({
    titulo: 'Checklist corrigido',
    detalhe: texto(s.note) ?? texto(s.motivo),
  }),
  APROVACAO_CLIENTE: (s) => ({
    titulo: texto(s.name) ?? 'Aprovação do cliente',
    detalhe: texto(s.note),
  }),
  PENDENCIA_ACAO: (s) => ({
    titulo: texto(s.name) ?? 'Ação na pendência',
    detalhe: texto(s.note),
  }),
  APROVACAO_CLIENTE_DESFEITA: (s) => ({
    titulo: 'Aprovação desfeita',
    detalhe: texto(s.note),
  }),
};

const STATUS_OP: Record<string, string> = {
  EM_PREENCHIMENTO: 'em preenchimento',
  COM_PENDENCIA: 'em conferência',
  APROVADO: 'aprovada',
  CANCELADO: 'cancelada',
};

function texto(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}
function dataHora(d: Date) {
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
function num(v: unknown) {
  return typeof v === 'number' ? v : 0;
}

export function montarLinhaTempo(
  d: DadosLinhaTempo,
  agora = new Date(),
): LinhaTempo {
  const eventos: EventoLinha[] = [];
  const etapas: EtapaLinha[] = [];
  const etapa = (e: Omit<EtapaLinha, 'duracaoMs'>) => {
    if (!e.inicio) return;
    const fim = e.fim ?? agora;
    etapas.push({
      ...e,
      duracaoMs: Math.max(0, fim.getTime() - e.inicio.getTime()),
    });
  };

  if (d.op)
    eventos.push({
      em: d.op.criadoEm,
      tipo: 'OP',
      titulo: 'OP aberta',
      autor: d.op.criadoPor,
    });

  for (const r of d.rodadas) {
    const rotulo = r.numero === 1 ? 'Checklist' : `Rodada ${r.numero}`;
    eventos.push({
      em: r.iniciadaEm,
      tipo: 'RODADA',
      titulo: `${rotulo} na fila`,
      detalhe: r.motivo,
      setor: r.setor,
    });
    if (r.assumidaEm) {
      eventos.push({
        em: r.assumidaEm,
        tipo: 'RODADA',
        titulo: `${rotulo} assumido`,
        autor: r.responsavel,
        setor: r.setor,
      });
    }
    if (r.concluidaEm) {
      eventos.push({
        em: r.concluidaEm,
        tipo: 'RODADA',
        titulo: `${rotulo} concluído`,
        autor: r.concluidaPor,
        setor: r.setor,
      });
    }
    const saiuDaFila = r.assumidaEm ?? r.concluidaEm;
    etapa({
      tipo: 'RODADA',
      titulo: `Na fila — ${rotulo.toLowerCase()}`,
      setor: r.setor,
      inicio: r.iniciadaEm,
      fim: saiuDaFila,
    });
    if (r.assumidaEm) {
      etapa({
        tipo: 'RODADA',
        titulo: `Preenchendo — ${rotulo.toLowerCase()}`,
        setor: r.setor,
        quem: r.concluidaPor ?? r.responsavel,
        inicio: r.assumidaEm,
        fim: r.concluidaEm,
      });
    }
  }

  for (const p of d.pendencias) {
    const nomeParte = NOME_PARTE[p.parte];
    const trams = [...p.tramitacoes].sort(
      (a, b) => a.criadaEm.getTime() - b.criadaEm.getTime(),
    );
    let setor: string | null = null;
    trams.forEach((t, i) => {
      setor = t.setorPara ?? setor ?? t.setorDe ?? null;
      eventos.push({
        em: t.criadaEm,
        tipo: 'PENDENCIA',
        titulo: t.descricao,
        detalhe: t.comentario,
        autor: t.autorNome,
        setor:
          t.setorPara && t.setorDe && t.setorPara !== t.setorDe
            ? `${t.setorDe} → ${t.setorPara}`
            : (t.setorPara ?? t.setorDe),
        parte: p.parte,
      });
      const titulo = ETAPA_PENDENCIA[t.statusPara];
      if (!titulo) return;
      const proxima = trams[i + 1]?.criadaEm ?? p.encerradaEm;
      etapa({
        tipo: 'PENDENCIA',
        titulo: nomeParte ? `${titulo} (${nomeParte.toLowerCase()})` : titulo,
        setor,
        inicio: t.criadaEm,
        fim: proxima,
        parte: p.parte,
      });
    });
  }

  for (const a of d.alteracoes) {
    const rev = `REV ${a.numero}`;
    const encerrada = a.status === 'CANCELADA' || a.status === 'SUBSTITUIDA';
    const fimAlteracao = a.concluidaEm ?? (encerrada ? a.atualizadaEm : null);
    eventos.push({
      em: a.recebidaEm,
      tipo: 'ALTERACAO',
      titulo: `${rev} recebida do cliente (${MEIO[a.canal] ?? a.canal})`,
      detalhe: [`${a.itens} pedido(s)`, a.observacao]
        .filter(Boolean)
        .join(' — '),
      autor: a.registradaPor,
    });
    if (a.assumidaEm)
      eventos.push({
        em: a.assumidaEm,
        tipo: 'ALTERACAO',
        titulo: `${rev} assumida`,
        autor: a.responsavel,
      });
    if (a.concluidaEm) {
      eventos.push({
        em: a.concluidaEm,
        tipo: 'ALTERACAO',
        titulo: `${rev} concluída`,
        detalhe: a.resultado,
        autor: a.concluidaPor,
      });
    } else if (encerrada) {
      eventos.push({
        em: a.atualizadaEm,
        tipo: 'ALTERACAO',
        titulo: `${rev} ${a.status === 'CANCELADA' ? 'cancelada' : 'substituída por revisão nova'}`,
        detalhe: a.motivoEncerramento,
      });
    }
    etapa({
      tipo: 'ALTERACAO',
      titulo: `${rev} aguardando arte-final`,
      setor: null,
      inicio: a.recebidaEm,
      fim: a.assumidaEm ?? fimAlteracao,
    });
    if (a.assumidaEm) {
      etapa({
        tipo: 'ALTERACAO',
        titulo: `${rev} em execução`,
        setor: null,
        quem: a.concluidaPor ?? a.responsavel,
        inicio: a.assumidaEm,
        fim: fimAlteracao,
      });
    }
  }

  for (const a of d.aprovacoes) {
    const versao = a.revisao === 0 ? 'versão original' : `REV ${a.revisao}`;
    const registradoDepois =
      Math.abs(a.registradoEm.getTime() - a.aprovadoEm.getTime()) > 60_000;
    eventos.push({
      em: a.aprovadoEm,
      tipo: 'APROVACAO',
      titulo: `${RESULTADO[a.resultado] ?? a.resultado} — ${versao}`,
      detalhe: [
        `${a.aprovadorNome} por ${MEIO[a.meio] ?? a.meio}`,
        a.observacao,
        registradoDepois
          ? `registrado no sistema em ${dataHora(a.registradoEm)}`
          : null,
        a.desfeitaEm ? `DESFEITO: ${a.motivoDesfeita ?? ''}` : null,
      ]
        .filter(Boolean)
        .join(' — '),
      autor: a.registradoPor,
    });
    if (a.desfeitaEm) {
      eventos.push({
        em: a.desfeitaEm,
        tipo: 'APROVACAO',
        titulo: `Aprovação desfeita — ${versao}`,
        detalhe: a.motivoDesfeita,
        autor: a.desfeitaPorNome,
      });
    }
  }

  for (const c of d.correcoes) {
    eventos.push({
      em: c.criadaEm,
      tipo: 'CORRECAO',
      titulo: `Checklist corrigido (rodada ${c.rodadaNumero})`,
      detalhe: c.motivo,
      autor: c.autorNome,
    });
  }

  for (const r of d.recados ?? []) {
    const para = r.setorPara ?? 'outro setor';
    eventos.push({
      em: r.criadoEm,
      tipo: 'RECADO',
      titulo: `Recado ${r.setorDe ? `de ${r.setorDe} ` : ''}para ${para}`,
      detalhe: r.texto,
      autor: r.autorNome,
      setor: r.setorDe ? `${r.setorDe} → ${para}` : para,
      parte: r.parte,
    });
    if (r.cienteEm) {
      eventos.push({
        em: r.cienteEm,
        tipo: 'RECADO',
        titulo: `${para} deu ciente no recado${r.setorDe ? ` de ${r.setorDe}` : ''}`,
        detalhe: r.resposta,
        autor: r.cienteNome,
        setor: para,
        parte: r.parte,
      });
    }
  }

  const mapa = d.op ? REGISTRO : { ...REGISTRO, ...REGISTRO_SO_AUDITORIA };
  for (const r of d.registros) {
    if (d.op && r.acao === 'CHECKLIST_CREATED') continue; // já vem da própria OP
    const fazer = mapa[r.acao];
    if (!fazer) continue;
    const { titulo, detalhe } = fazer(r.snapshot ?? {});
    eventos.push({
      em: r.em,
      tipo:
        r.acao === 'CHECKLIST_CREATED' || r.acao === 'CHECKLIST_DELETED'
          ? 'OP'
          : 'REGISTRO',
      titulo,
      detalhe,
      autor: r.autor,
    });
  }

  eventos.sort((a, b) => a.em.getTime() - b.em.getTime());
  etapas.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());

  const inicio = d.op?.criadoEm ?? eventos[0]?.em ?? null;
  const emAndamento = etapas.some((e) => e.fim === null);
  const encerrada = d.op ? d.op.encerrada : true;
  const fim = encerrada && !emAndamento ? (eventos.at(-1)?.em ?? inicio) : null;

  const soma = new Map<string, TempoPorSetor>();
  for (const e of etapas) {
    const setor =
      e.setor ??
      (e.tipo === 'ALTERACAO' ? 'Revisões (arte-final)' : 'Sem setor');
    const t = soma.get(setor) ?? { setor, duracaoMs: 0, etapas: 0 };
    t.duracaoMs += e.duracaoMs;
    t.etapas++;
    soma.set(setor, t);
  }

  return {
    inicio,
    fim,
    totalMs: inicio
      ? Math.max(0, (fim ?? agora).getTime() - inicio.getTime())
      : 0,
    eventos,
    etapas,
    porSetor: [...soma.values()].sort((a, b) => b.duracaoMs - a.duracaoMs),
  };
}
