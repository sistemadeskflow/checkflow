"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CANAL_ALTERACAO, STATUS_ALTERACAO, duracao } from "@/lib/alteracoes";
import { useAcaoAlteracao } from "@/lib/hooks";
import { dataHora } from "@/lib/rotulos";
import type { Alteracao } from "@/lib/types";
import EnderecoRede from "@/components/checklist/EnderecoRede";
import ImagensChecklist from "@/components/checklist/ImagensChecklist";
import Modal from "@/components/ui/Modal";
import { Selo } from "@/components/ui/form";

const inputStyle = {
  background: "var(--bg-2)",
  border: "1px solid var(--border)",
  color: "var(--text-1)",
};
const erro = (padrao: string) => (err: unknown) =>
  toast.error(err instanceof ApiError ? err.message : padrao);

/**
 * Uma alteração (REVn): o que o cliente pediu e, para quem assumiu, a execução — marcar cada
 * item como feito (ou explicar na nota por que não) e descrever o que foi realizado.
 */
export default function ExecutarAlteracao({
  alteracao: a,
  onClose,
}: {
  alteracao: Alteracao;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const acoes = useAcaoAlteracao();
  const [itens, setItens] = useState(() =>
    a.itens.map((i) => ({ id: i.id, feito: i.feito, nota: i.nota ?? "" })),
  );
  const [resultado, setResultado] = useState(a.resultado ?? "");
  const gestao = user?.role === "ADMIN" || user?.role === "GESTOR";
  const executando =
    a.status === "EM_EXECUCAO" && (a.responsavel?.id === user?.id || gestao);
  const aberta = a.status === "RECEBIDA" || a.status === "EM_EXECUCAO";
  const ocupado = Object.values(acoes).some((m) => m.isPending);
  const feitos = itens.filter((i) => i.feito).length;

  const mudar = (
    id: string,
    campo: "feito" | "nota",
    valor: boolean | string,
  ) =>
    setItens((l) => l.map((i) => (i.id === id ? { ...i, [campo]: valor } : i)));

  function assumir() {
    acoes.assumir.mutate(a.id, {
      onSuccess: () =>
        toast.success(`REV${a.numero} da OP ${a.checklist.referencia} é sua`),
      onError: erro("Não foi possível assumir"),
    });
  }
  function devolver() {
    acoes.progresso.mutate(
      { id: a.id, itens },
      {
        onSuccess: () =>
          acoes.liberar.mutate(a.id, {
            onSuccess: () => (toast.success("Devolvida ao quadro"), onClose()),
            onError: erro("Erro ao devolver"),
          }),
        onError: erro("Erro ao salvar"),
      },
    );
  }
  function salvar() {
    acoes.progresso.mutate(
      { id: a.id, itens },
      {
        onSuccess: () => toast.success("Progresso salvo"),
        onError: erro("Erro ao salvar"),
      },
    );
  }
  function concluir(e: React.FormEvent) {
    e.preventDefault();
    acoes.concluir.mutate(
      { id: a.id, itens, resultado },
      {
        onSuccess: () => {
          toast.success(
            `REV${a.numero} da OP ${a.checklist.referencia} concluída`,
          );
          onClose();
        },
        onError: erro("Erro ao concluir"),
      },
    );
  }
  function cancelar() {
    const motivo = prompt(
      `Cancelar a REV${a.numero} da OP ${a.checklist.referencia}? Informe o motivo:`,
    );
    if (!motivo?.trim()) return;
    acoes.cancelar.mutate(
      { id: a.id, motivo },
      {
        onSuccess: () => (toast.success("Alteração cancelada"), onClose()),
        onError: erro("Erro ao cancelar"),
      },
    );
  }

  return (
    <Modal
      titulo={`OP ${a.checklist.referencia} — REV${a.numero}`}
      onClose={onClose}
      largura="max-w-3xl"
    >
      <form
        onSubmit={concluir}
        className="space-y-3"
        data-testid="executar-alteracao"
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div
            className="text-[12px] space-y-0.5"
            style={{ color: "var(--text-2)" }}
          >
            <div>
              <b style={{ color: "var(--text-1)" }}>
                {a.checklist.client.name}
              </b>{" "}
              ·{" "}
              <Link
                href={`/checklists/${a.checklist.id}`}
                style={{ color: "var(--accent)" }}
              >
                ver OP
              </Link>
            </div>
            <div style={{ color: "var(--text-3)" }}>
              <i className={CANAL_ALTERACAO[a.canal].icone} /> Recebida{" "}
              {dataHora(a.recebidaEm)} por{" "}
              {CANAL_ALTERACAO[a.canal].texto.toLowerCase()} · registrada por{" "}
              {a.registradaPor.name}
            </div>
            {a.responsavel && (
              <div style={{ color: "var(--text-3)" }}>
                Com {a.responsavel.name}
                {a.assumidaEm &&
                  ` desde ${dataHora(a.assumidaEm)} (aguardou ${duracao(a.recebidaEm, a.assumidaEm)})`}
              </div>
            )}
            {a.concluidaEm && (
              <div style={{ color: "var(--text-3)" }}>
                Concluída {dataHora(a.concluidaEm)} por {a.concluidaPor?.name} —{" "}
                {duracao(a.recebidaEm, a.concluidaEm)} desde o recebimento
              </div>
            )}
          </div>
          <Selo rotulo={STATUS_ALTERACAO[a.status]} />
        </div>

        {a.enderecoRede && <EnderecoRede caminho={a.enderecoRede} />}
        {a.observacao && (
          <p
            className="text-[12px] p-2 rounded-md whitespace-pre-wrap"
            style={{ background: "var(--bg-2)", color: "var(--text-2)" }}
          >
            {a.observacao}
          </p>
        )}
        {a.motivoEncerramento && (
          <p
            className="text-[12px] p-2 rounded-md"
            style={{ background: "var(--c-err-dim)", color: "var(--c-err)" }}
          >
            {a.motivoEncerramento}
          </p>
        )}

        {a.itens.length > 0 && (
          <div
            className="rounded-md overflow-hidden"
            style={{ border: "1px solid var(--border)" }}
          >
            <div
              className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider flex justify-between"
              style={{ background: "var(--bg-2)", color: "var(--text-3)" }}
            >
              <span>O que o cliente pediu</span>
              <span>
                {feitos}/{itens.length} feito{itens.length > 1 ? "s" : ""}
              </span>
            </div>
            {a.itens.map((item, idx) => {
              const estado = itens[idx];
              return (
                <div
                  key={item.id}
                  className="px-3 py-2 space-y-1"
                  style={{ borderTop: "1px solid var(--border)" }}
                  data-item={item.paginas || item.descricao}
                >
                  <label
                    className="flex items-start gap-2 text-[13px]"
                    style={{ color: "var(--text-1)" }}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={estado.feito}
                      disabled={!executando}
                      onChange={(e) =>
                        mudar(item.id, "feito", e.target.checked)
                      }
                      aria-label={`Feito: ${item.descricao}`}
                    />
                    <span>
                      {item.paginas && (
                        <b
                          className="mr-1.5 px-1.5 rounded text-[11px]"
                          style={{
                            background: "var(--accent-dim)",
                            color: "var(--accent)",
                          }}
                        >
                          pág. {item.paginas}
                        </b>
                      )}
                      <span
                        style={{
                          textDecoration: estado.feito
                            ? "line-through"
                            : undefined,
                          opacity: estado.feito ? 0.7 : 1,
                        }}
                      >
                        {item.descricao}
                      </span>
                    </span>
                  </label>
                  {executando ? (
                    <input
                      aria-label={`Nota: ${item.descricao}`}
                      value={estado.nota}
                      onChange={(e) => mudar(item.id, "nota", e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                      placeholder={
                        estado.feito
                          ? "Nota (opcional)"
                          : "Se não for fazer, explique por quê"
                      }
                      className="w-full ml-6 px-2 py-1 rounded-md text-[12px] outline-none"
                      style={{ ...inputStyle, width: "calc(100% - 1.5rem)" }}
                    />
                  ) : (
                    estado.nota && (
                      <p
                        className="ml-6 text-[12px]"
                        style={{ color: "var(--text-3)" }}
                      >
                        <i className="ri-sticky-note-line" /> {estado.nota}
                      </p>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}

        <ImagensChecklist checklistId={a.checklist.id} alteracaoId={a.id} />

        {(executando || a.resultado) && (
          <label className="block">
            <span
              className="block text-[12px] mb-1 font-medium"
              style={{ color: "var(--text-1)" }}
            >
              O que foi realizado {executando && "*"}
            </span>
            {executando ? (
              <textarea
                required
                minLength={3}
                value={resultado}
                onChange={(e) => setResultado(e.target.value)}
                rows={3}
                placeholder="Ex.: trocada a foto da p.5, corrigido o texto das p.12 a 14, gerado PDF REV2 na pasta"
                className="w-full px-3 py-2 rounded-md text-[13px] outline-none resize-none"
                style={inputStyle}
              />
            ) : (
              <p
                className="text-[13px] p-2 rounded-md whitespace-pre-wrap"
                style={{ background: "var(--bg-2)", color: "var(--text-1)" }}
              >
                {a.resultado}
              </p>
            )}
          </label>
        )}

        <div className="flex justify-between gap-2 flex-wrap pt-1">
          <div>
            {aberta && (
              <button
                type="button"
                onClick={cancelar}
                disabled={ocupado}
                className="px-3 py-1.5 rounded-md text-[12px]"
                style={{ color: "var(--c-err)" }}
              >
                Cancelar alteração
              </button>
            )}
          </div>
          <div className="flex gap-2">
            {a.status === "RECEBIDA" && (
              <button
                type="button"
                onClick={assumir}
                disabled={ocupado}
                className="px-4 py-1.5 rounded-md text-[12px] font-semibold"
                style={{ background: "var(--accent)", color: "#00131c" }}
              >
                <i className="ri-hand-coin-line" /> Assumir
              </button>
            )}
            {executando && (
              <>
                <button
                  type="button"
                  onClick={devolver}
                  disabled={ocupado}
                  className="px-3 py-1.5 rounded-md text-[12px]"
                  style={{
                    color: "var(--text-2)",
                    border: "1px solid var(--border)",
                  }}
                >
                  Devolver ao quadro
                </button>
                <button
                  type="button"
                  onClick={salvar}
                  disabled={ocupado}
                  className="px-3 py-1.5 rounded-md text-[12px]"
                  style={{
                    color: "var(--text-1)",
                    border: "1px solid var(--border)",
                    background: "var(--bg-2)",
                  }}
                >
                  Salvar progresso
                </button>
                <button
                  type="submit"
                  disabled={ocupado}
                  className="px-4 py-1.5 rounded-md text-[12px] font-semibold"
                  style={{ background: "var(--c-success)", color: "#fff" }}
                >
                  <i className="ri-check-line" /> Concluir alteração
                </button>
              </>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
