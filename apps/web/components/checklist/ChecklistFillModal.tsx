"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import {
  useConcluirChecklist,
  useCorrigirChecklist,
  useDestinosDoSetor,
  useSalvarFicha,
} from "@/lib/hooks";
import ChecklistFields, { isConferido } from "./ChecklistFields";
import FichaTecnicaForm, {
  edicaoParaEnvio,
  fichaParaEdicao,
  type FichaEdicao,
} from "./FichaTecnicaForm";
import ImagensChecklist from "./ImagensChecklist";
import OrcadoJdf, { textoDivergencia, useComparacaoOrcado } from "./OrcadoJdf";
import PreflightArquivo from "./PreflightArquivo";
import ServicosOp from "./ServicosOp";
import type { ChecklistDetalhe, Rodada } from "@/lib/types";

/**
 * Preenchimento do Check-List Pré-Impressão: a ficha técnica do Deskflow (elementos
 * dinâmicos Capa/Miolo…) e, se o checklist tiver, os itens de conferência
 * (OK/Problema/N-A). "Salvar" guarda e continua depois; "Concluir" fecha a rodada.
 *
 * `corrigir`: mesma tela sobre a última rodada JÁ concluída (preenchida errado) — grava a
 * correção com o motivo, sem mexer no fluxo.
 */
export default function ChecklistFillModal({
  checklist,
  rodada,
  corrigir = false,
  onDone,
  onCancel,
}: {
  checklist: ChecklistDetalhe;
  rodada: Rodada;
  corrigir?: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const items = checklist.versao.itens;
  // na correção, parte da ficha como ficou na conclusão da rodada
  const [ficha, setFicha] = useState<FichaEdicao>(() =>
    fichaParaEdicao(
      corrigir ? (rodada.fichaSnapshot ?? checklist.ficha) : checklist.ficha,
    ),
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rodada.respostas.map((r) => [r.itemId, r.valor])),
  );
  const [motivo, setMotivo] = useState("");
  // o que diverge do orçado (JDF) vai junto: vira problema de estrutura na pendência
  const comparacao = useComparacaoOrcado(checklist.id, checklist.client.name, ficha);
  const divergenciasOrcado = comparacao.orcado
    ? comparacao.linhas.filter((l) => l.situacao === "DIVERGE").map(textoDivergencia)
    : undefined;
  // arquivo E estrutura com problema: vira duas pendências — quem conclui escolhe o setor de cada uma
  const conferencia = checklist.versao.modelo.setorPendencia;
  const vaiSeparar =
    !corrigir &&
    !!String(ficha.data.problemasArquivo ?? "").trim() &&
    (!!divergenciasOrcado?.length || Object.values(values).some((v) => v === "PROBLEMA"));
  const { data: destinos } = useDestinosDoSetor(vaiSeparar ? conferencia.id : undefined);
  const [escolhaArquivo, setDestinoArquivoId] = useState("");
  const [escolhaEstrutura, setDestinoEstruturaId] = useState("");
  // padrão do modelo (Configurações › Checklists); sem padrão, a escolha é obrigatória
  const modelo = checklist.versao.modelo;
  const destinoArquivoId = escolhaArquivo || modelo.setorArquivo?.id || "";
  const destinoEstruturaId = escolhaEstrutura || modelo.setorEstrutura?.id || "";
  const opcoesDestino = [
    ...(destinos ?? []),
    ...[modelo.setorArquivo, modelo.setorEstrutura].filter((s): s is NonNullable<typeof s> => !!s),
  ].filter((s, i, l) => l.findIndex((x) => x.id === s.id) === i);
  const salvarFicha = useSalvarFicha(checklist.id);
  const concluir = useConcluirChecklist();
  const correcao = useCorrigirChecklist();
  const ocupado =
    salvarFicha.isPending || concluir.isPending || correcao.isPending;

  const conferiveis = items.filter((i) => i.tipo !== "TEXT");
  const totalConferidos = conferiveis.filter((i) =>
    isConferido(values[i.id] ?? ""),
  ).length;
  const orcados = Object.fromEntries(
    rodada.respostas
      .filter((r) => r.valorOrcado)
      .map((r) => [r.itemId, r.valorOrcado]),
  );
  const erro = (padrao: string) => (err: unknown) =>
    toast.error(err instanceof ApiError ? err.message : padrao);
  const respostas = () =>
    items.map((item) => ({
      itemId: item.id,
      valor: values[item.id] ?? (item.tipo === "BOOLEAN" ? "false" : ""),
    }));

  function salvar() {
    salvarFicha.mutate(edicaoParaEnvio(ficha), {
      onSuccess: () => toast.success("Ficha técnica salva"),
      onError: erro("Erro ao salvar ficha técnica"),
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (corrigir) {
      correcao.mutate(
        {
          id: checklist.id,
          ficha: edicaoParaEnvio(ficha),
          respostas: respostas(),
          motivo,
          divergenciasOrcado,
        },
        {
          onSuccess: () => {
            toast.success(
              "Correção salva — registrada na linha do tempo da OP",
            );
            onDone();
          },
          onError: erro("Erro ao salvar correção"),
        },
      );
      return;
    }
    salvarFicha.mutate(edicaoParaEnvio(ficha), {
      onError: erro("Erro ao salvar ficha técnica"),
      onSuccess: () =>
        concluir.mutate(
          {
            id: checklist.id,
            respostas: respostas(),
            divergenciasOrcado,
            ...(vaiSeparar ? { destinoArquivoId: destinoArquivoId || undefined, destinoEstruturaId: destinoEstruturaId || undefined } : {}),
          },
          {
            onSuccess: (c) => {
              const abertas = c.pendencias.filter(
                (p) => !["RESOLVIDA", "CANCELADA"].includes(p.status),
              );
              toast.success(
                abertas.length > 1
                  ? `Checklist concluído — ${abertas.length} pendências (arquivo e estrutura) para ${abertas[0].setorAtual.name}`
                  : `Checklist concluído — enviado para conferência do ${abertas[0]?.setorAtual.name ?? "PCP"}`,
              );
              onDone();
            },
            onError: erro("Erro ao concluir checklist"),
          },
        ),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={checklist.versao.modelo.nome}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-lg"
        style={{ background: "var(--bg-0)", border: "1px solid var(--border)" }}
      >
        <div
          className="flex items-center justify-between px-4 py-3 sticky top-0 z-10"
          style={{
            background: "var(--bg-1)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div className="min-w-0">
            <h2
              className="text-[13px] font-semibold"
              style={{ color: "var(--text-1)" }}
            >
              {corrigir && (
                <span style={{ color: "var(--c-warn)" }}>Corrigir · </span>
              )}
              {checklist.versao.modelo.nome} — OP {checklist.referencia}
            </h2>
            <p
              className="text-[11px] mt-0.5 flex items-center gap-2 flex-wrap"
              style={{ color: "var(--text-3)" }}
            >
              <b style={{ color: "var(--text-2)" }}>{checklist.client.name}</b>
              {conferiveis.length > 0 && (
                <span>
                  · {totalConferidos}/{conferiveis.length} conferidos
                </span>
              )}
              {corrigir && (
                <span>
                  · rodada {rodada.numero}, concluída por{" "}
                  {rodada.concluidaPor?.name ?? "—"}
                </span>
              )}
              {!corrigir && rodada.numero > 1 && rodada.motivo && (
                <span
                  className="px-1.5 py-0.5 rounded"
                  style={{
                    background: "var(--c-warn-dim)",
                    color: "var(--c-warn)",
                  }}
                >
                  <i className="ri-refresh-line" /> {rodada.motivo}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar"
            style={{ color: "var(--text-3)" }}
          >
            <i className="ri-close-line text-lg" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {checklist.servicosIds.length > 0 && (
            <div
              className="flex items-center gap-2 flex-wrap text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-3)" }}
            >
              O que realizar <ServicosOp ids={checklist.servicosIds} feitos={checklist.servicosRealizados} />
            </div>
          )}
          {corrigir && (
            <p
              className="text-[12px] p-3 rounded-md"
              style={{
                background: "var(--c-warn-dim)",
                color: "var(--c-warn)",
              }}
            >
              <i className="ri-information-line" /> A correção regrava a ficha e
              a conferência desta rodada. A OP continua onde está no fluxo. O
              que estava preenchido antes fica guardado no{" "}
              <b>Histórico de correções</b> da OP (campo, valor antigo e novo,
              quem corrigiu e o motivo).
            </p>
          )}
          <OrcadoJdf
            checklistId={checklist.id}
            clienteNome={checklist.client.name}
            ficha={ficha}
          />
          <PreflightArquivo
            checklistId={checklist.id}
            onCopiarProblemas={(texto) =>
              setFicha((f) => ({
                ...f,
                data: {
                  ...f.data,
                  problemasArquivo: [f.data.problemasArquivo?.trim(), texto]
                    .filter(Boolean)
                    .join("\n"),
                },
              }))
            }
          />
          <FichaTecnicaForm
            value={ficha}
            onChange={setFicha}
            enderecoRede={checklist.enderecoRede}
            lerArquivo={checklist.id}
            aviso={{
              checklistId: checklist.id,
              op: checklist.referencia,
              client: checklist.client,
            }}
          />
          <ImagensChecklist
            checklistId={checklist.id}
            elementos={ficha.elements.map((e) => e.nome)}
          />

          {items.length > 0 && (
            <div
              className="rounded-lg p-4"
              style={{
                background: "var(--bg-1)",
                border: "1px solid var(--border)",
              }}
            >
              <h3
                className="text-[11px] font-bold uppercase tracking-widest mb-3"
                style={{ color: "var(--accent)" }}
              >
                Conferência
              </h3>
              <ChecklistFields
                items={items}
                values={values}
                setValue={(id, v) =>
                  setValues((prev) => ({ ...prev, [id]: v }))
                }
                orcados={orcados}
              />
            </div>
          )}

          {corrigir && (
            <label className="block">
              <span
                className="block text-[12px] mb-1 font-medium"
                style={{ color: "var(--text-1)" }}
              >
                Motivo da correção *
              </span>
              <textarea
                required
                minLength={3}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                placeholder="Ex.: marquei 4x4 na guarda, o correto é 4x2"
                className="w-full px-3 py-2 rounded-md text-[12px] outline-none resize-none"
                style={{
                  background: "var(--bg-2)",
                  border: "1px solid var(--border)",
                  color: "var(--text-1)",
                }}
              />
            </label>
          )}
        </div>

        <div
          className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 sticky bottom-0"
          style={{
            background: "var(--bg-1)",
            borderTop: "1px solid var(--border)",
          }}
        >
          {vaiSeparar && (
            <div className="w-full flex flex-wrap items-center gap-2 text-[12px]" data-testid="destinos-partes" style={{ color: "var(--text-2)" }}>
              <span>
                <i className="ri-git-branch-line" /> Vai separar em duas pendências:
              </span>
              <label className="flex items-center gap-1">
                <b>Arquivo</b> →
                <select
                  required
                  aria-label="Setor do arquivo"
                  value={destinoArquivoId}
                  onChange={(e) => setDestinoArquivoId(e.target.value)}
                  className="px-2 py-1 rounded-md text-[12px]"
                  style={{ background: "var(--bg-2)", border: "1px solid var(--border)", color: "var(--text-1)" }}
                >
                  <option value="">Escolha…</option>
                  {opcoesDestino.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.id === conferencia.id ? " (conferência)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1">
                <b>Estrutura</b> →
                <select
                  required
                  aria-label="Setor da estrutura"
                  value={destinoEstruturaId}
                  onChange={(e) => setDestinoEstruturaId(e.target.value)}
                  className="px-2 py-1 rounded-md text-[12px]"
                  style={{ background: "var(--bg-2)", border: "1px solid var(--border)", color: "var(--text-1)" }}
                >
                  <option value="">Escolha…</option>
                  {opcoesDestino.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.id === conferencia.id ? " (conferência)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-md text-[12px]"
            style={{
              color: "var(--text-2)",
              border: "1px solid var(--border)",
            }}
          >
            Cancelar
          </button>
          {!corrigir && (
            <button
              type="button"
              onClick={salvar}
              disabled={ocupado}
              className="px-3 py-1.5 rounded-md text-[12px] font-medium"
              style={{
                background: "var(--bg-2)",
                color: "var(--text-1)",
                border: "1px solid var(--border)",
              }}
            >
              <i className="ri-save-line mr-1" />
              Salvar Ficha Técnica
            </button>
          )}
          {!!divergenciasOrcado?.length && (
            <span
              className="text-[11px] mr-auto"
              style={{ color: "var(--c-err)" }}
              title={divergenciasOrcado.join(" · ")}
              data-testid="aviso-divergencias"
            >
              <i className="ri-error-warning-line" /> {divergenciasOrcado.length} divergência
              {divergenciasOrcado.length > 1 ? "s" : ""} do orçado vão como problema de estrutura
            </span>
          )}
          <button
            type="submit"
            disabled={ocupado}
            className="px-3 py-1.5 rounded-md text-[12px] font-medium"
            style={{ background: "var(--accent)", color: "#00131c" }}
          >
            {corrigir ? "Salvar correção" : "Concluir checklist"}
          </button>
        </div>
      </form>
    </div>
  );
}
