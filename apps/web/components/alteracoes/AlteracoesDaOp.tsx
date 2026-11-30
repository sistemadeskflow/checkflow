"use client";

import { useState } from "react";
import { CANAL_ALTERACAO, STATUS_ALTERACAO, duracao } from "@/lib/alteracoes";
import { useAlteracoesDaOp } from "@/lib/hooks";
import { dataHora } from "@/lib/rotulos";
import type { ChecklistDetalhe } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import { Selo, cartaoStyle } from "@/components/ui/form";
import ExecutarAlteracao from "./ExecutarAlteracao";
import RegistrarAlteracao from "./RegistrarAlteracao";

/** Histórico de alterações do cliente na OP: REV1, REV2… — o pedido × o que foi feito. */
export default function AlteracoesDaOp({
  checklist,
}: {
  checklist: ChecklistDetalhe;
}) {
  const { data: revs = [] } = useAlteracoesDaOp(checklist.id);
  const [registrando, setRegistrando] = useState(false);
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const aberta = revs.find((r) => r.id === abertaId);

  return (
    <div
      className="rounded-lg p-3"
      style={cartaoStyle}
      data-testid="alteracoes-op"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3
          className="text-[11px] font-bold uppercase tracking-widest"
          style={{ color: "var(--accent)" }}
        >
          <i className="ri-file-edit-line" /> Alterações do cliente{" "}
          {revs.length > 0 && (
            <span style={{ color: "var(--text-3)" }}>({revs.length})</span>
          )}
        </h3>
        {checklist.status !== "CANCELADO" && (
          <button
            type="button"
            onClick={() => setRegistrando(true)}
            className="px-2.5 py-1 rounded-md text-[11px] font-medium"
            style={{ background: "var(--c-warn-dim)", color: "var(--c-warn)" }}
          >
            <i className="ri-add-line" /> Registrar alteração
          </button>
        )}
      </div>

      {revs.length === 0 ? (
        <p className="text-[12px]" style={{ color: "var(--text-3)" }}>
          Nenhuma alteração recebida.
        </p>
      ) : (
        <ol className="space-y-2">
          {[...revs].reverse().map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setAbertaId(r.id)}
                className="w-full text-left p-2.5 rounded-md space-y-1"
                style={{ background: "var(--bg-2)" }}
                data-rev={r.numero}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className="text-[12px]"
                    style={{ color: "var(--text-1)" }}
                  >
                    <b style={{ color: "var(--c-warn)" }}>REV{r.numero}</b> ·
                    recebida {dataHora(r.recebidaEm)}{" "}
                    <i
                      className={CANAL_ALTERACAO[r.canal].icone}
                      style={{ color: "var(--text-3)" }}
                    />
                  </span>
                  <Selo rotulo={STATUS_ALTERACAO[r.status]} pequeno />
                </div>
                {r.observacao && (
                  <p
                    className="text-[12px] whitespace-pre-wrap"
                    style={{ color: "var(--text-2)" }}
                  >
                    {r.observacao}
                  </p>
                )}
                <ul
                  className="text-[12px] space-y-0.5"
                  style={{ color: "var(--text-2)" }}
                >
                  {r.itens.map((i) => (
                    <li key={i.id}>
                      <i
                        className={
                          i.feito
                            ? "ri-checkbox-line"
                            : "ri-checkbox-blank-line"
                        }
                        style={{
                          color: i.feito ? "var(--c-success)" : "var(--text-3)",
                        }}
                      />{" "}
                      {i.paginas && <b>pág. {i.paginas}: </b>}
                      {i.descricao}
                      {i.nota && (
                        <span style={{ color: "var(--text-3)" }}>
                          {" "}
                          — {i.nota}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {r.resultado && (
                  <p className="text-[12px]" style={{ color: "var(--text-1)" }}>
                    <i
                      className="ri-check-double-line"
                      style={{ color: "var(--c-success)" }}
                    />{" "}
                    {r.resultado}
                    <span style={{ color: "var(--text-3)" }}>
                      {" "}
                      — {r.concluidaPor?.name},{" "}
                      {r.concluidaEm && dataHora(r.concluidaEm)} (
                      {r.concluidaEm && duracao(r.recebidaEm, r.concluidaEm)})
                    </span>
                  </p>
                )}
                {r.status === "EM_EXECUCAO" && (
                  <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
                    Com {r.responsavel?.name}
                  </p>
                )}
                {r.motivoEncerramento && (
                  <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
                    {r.motivoEncerramento}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}

      {aberta && (
        <ExecutarAlteracao
          key={`${aberta.id}-${aberta.status}`}
          alteracao={aberta}
          onClose={() => setAbertaId(null)}
        />
      )}
      {registrando && (
        <Modal
          titulo={`Registrar alteração — OP ${checklist.referencia}`}
          onClose={() => setRegistrando(false)}
          largura="max-w-2xl"
        >
          <RegistrarAlteracao
            op={{
              id: checklist.id,
              referencia: checklist.referencia,
              cliente: checklist.client.name,
              enderecoRede: checklist.enderecoRede,
            }}
            onDone={() => setRegistrando(false)}
          />
        </Modal>
      )}
    </div>
  );
}
