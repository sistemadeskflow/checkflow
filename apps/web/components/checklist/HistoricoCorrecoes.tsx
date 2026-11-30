"use client";

import { useState } from "react";
import { cartaoStyle } from "@/components/ui/form";
import { dataHora } from "@/lib/rotulos";
import type { CorrecaoChecklist } from "@/lib/types";

/**
 * Histórico de correções da ficha/conferência: cada correção guarda quem, quando, o motivo e,
 * campo a campo, o valor que estava antes e o que ficou. Mais recente primeiro.
 */
export default function HistoricoCorrecoes({
  correcoes,
}: {
  correcoes: CorrecaoChecklist[];
}) {
  const [aberta, setAberta] = useState<string | null>(correcoes[0]?.id ?? null);
  if (correcoes.length === 0) return null;

  return (
    <div
      className="rounded-lg p-3"
      style={cartaoStyle}
      data-testid="historico-correcoes"
    >
      <h3
        className="text-[11px] font-bold uppercase tracking-widest mb-2"
        style={{ color: "var(--accent)" }}
      >
        <i className="ri-history-line" /> Histórico de correções (
        {correcoes.length})
      </h3>
      <div className="space-y-2">
        {correcoes.map((c) => {
          const expandida = aberta === c.id;
          return (
            <div
              key={c.id}
              className="rounded-md"
              style={{ border: "1px solid var(--border)" }}
            >
              <button
                type="button"
                onClick={() => setAberta(expandida ? null : c.id)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left"
              >
                <span
                  className="text-[12px] min-w-0"
                  style={{ color: "var(--text-2)" }}
                >
                  <b style={{ color: "var(--text-1)" }}>{c.autorNome}</b> ·{" "}
                  {dataHora(c.criadaEm)} · rodada {c.rodadaNumero}
                  <span
                    className="block truncate"
                    style={{ color: "var(--text-3)" }}
                  >
                    Motivo: {c.motivo}
                  </span>
                </span>
                <span
                  className="text-[11px] shrink-0"
                  style={{ color: "var(--text-3)" }}
                >
                  {c.mudancas.length}{" "}
                  {c.mudancas.length === 1 ? "alteração" : "alterações"}{" "}
                  <i
                    className={
                      expandida ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"
                    }
                  />
                </span>
              </button>
              {expandida && (
                <table
                  className="w-full text-[12px]"
                  style={{ borderTop: "1px solid var(--border)" }}
                >
                  <thead>
                    <tr style={{ color: "var(--text-3)" }}>
                      <th className="text-left font-medium px-3 py-1.5 w-[34%]">
                        Campo
                      </th>
                      <th className="text-left font-medium px-3 py-1.5">
                        Antes
                      </th>
                      <th className="text-left font-medium px-3 py-1.5">
                        Depois
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.mudancas.map((m, i) => (
                      <tr
                        key={i}
                        style={{ borderTop: "1px solid var(--border)" }}
                      >
                        <td
                          className="px-3 py-1.5 align-top"
                          style={{ color: "var(--text-2)" }}
                        >
                          {m.campo}
                        </td>
                        <td
                          className="px-3 py-1.5 align-top whitespace-pre-wrap line-through"
                          style={{ color: "var(--c-err)" }}
                        >
                          {m.de}
                        </td>
                        <td
                          className="px-3 py-1.5 align-top whitespace-pre-wrap"
                          style={{ color: "var(--c-ok, var(--text-1))" }}
                        >
                          {m.para}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
