"use client";

import {
  COR_ALERTA,
  duracao,
  nivelAlerta,
  CANAL_ALTERACAO,
} from "@/lib/alteracoes";
import type { Alteracao } from "@/lib/types";

/**
 * Cartão do quadro de alterações. Recebida e ainda sem ninguém: o tempo esperando vira
 * amarelo na metade do limite e vermelho passado o limite (Configurações › Geral).
 */
export default function CartaoAlteracao({
  a,
  agora,
  alertaHoras,
  onAbrir,
}: {
  a: Alteracao;
  agora: number;
  alertaHoras: number;
  onAbrir: () => void;
}) {
  const nivel = nivelAlerta(a, agora, alertaHoras);
  const cor = COR_ALERTA[nivel];
  const feitos = a.itens.filter((i) => i.feito).length;
  const paginas = a.itens.map((i) => i.paginas).filter(Boolean);

  return (
    <button
      type="button"
      onClick={onAbrir}
      data-alteracao={`${a.checklist.referencia}-REV${a.numero}`}
      data-alerta={nivel}
      className={`w-full text-left p-3 rounded-lg space-y-1.5 ${nivel === "atrasada" ? "animate-[pulse_2s_ease-in-out_infinite]" : ""}`}
      style={{
        background: cor.fundo,
        border: `1px solid ${cor.borda}`,
        borderLeftWidth: nivel === "ok" ? 1 : 4,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[13px] font-semibold truncate"
          style={{ color: "var(--text-1)" }}
        >
          OP {a.checklist.referencia}
        </span>
        <span
          className="text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0"
          style={{ background: "var(--c-warn-dim)", color: "var(--c-warn)" }}
        >
          REV{a.numero}
        </span>
      </div>
      <div className="text-[11px] truncate" style={{ color: "var(--text-2)" }}>
        {a.checklist.client.name}
      </div>
      {a.observacao && (
        <div
          className="text-[11px] line-clamp-2 whitespace-pre-wrap"
          style={{ color: "var(--text-2)" }}
        >
          {a.observacao}
        </div>
      )}
      <div className="text-[11px]" style={{ color: "var(--text-3)" }}>
        {a.itens.length > 0 && (
          <>
            {a.itens.length} item(ns)
            {paginas.length > 0 && ` · pág. ${paginas.join(", ")}`}
            {a.status === "EM_EXECUCAO" &&
              ` · ${feitos}/${a.itens.length} feito(s)`}
          </>
        )}
        {a._count.imagens > 0 && (
          <span>
            {" "}
            · <i className="ri-image-line" /> {a._count.imagens}
          </span>
        )}
      </div>
      <div
        className="text-[11px] flex items-center justify-between gap-2"
        style={{ color: cor.texto }}
      >
        {a.status === "RECEBIDA" && (
          <span className="font-semibold">
            <i
              className={
                nivel === "atrasada" ? "ri-alarm-warning-fill" : "ri-time-line"
              }
            />{" "}
            aguardando há {duracao(a.recebidaEm, agora)}
          </span>
        )}
        {a.status === "EM_EXECUCAO" && (
          <span style={{ color: "var(--text-3)" }}>
            <i className="ri-user-line" /> {a.responsavel?.name} · há{" "}
            {duracao(a.assumidaEm ?? a.recebidaEm, agora)}
          </span>
        )}
        {a.status === "CONCLUIDA" && (
          <span style={{ color: "var(--text-3)" }}>
            <i className="ri-check-line" /> {a.concluidaPor?.name} · em{" "}
            {duracao(a.recebidaEm, a.concluidaEm ?? agora)}
          </span>
        )}
        <span
          style={{ color: "var(--text-3)" }}
          title={CANAL_ALTERACAO[a.canal].texto}
        >
          <i className={CANAL_ALTERACAO[a.canal].icone} />
        </span>
      </div>
    </button>
  );
}
