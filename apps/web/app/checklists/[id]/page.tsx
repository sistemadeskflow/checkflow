"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import AppShell from "@/components/AppShell";
import ChecklistFields from "@/components/checklist/ChecklistFields";
import ChecklistFillModal from "@/components/checklist/ChecklistFillModal";
import FichaTecnicaForm, {
  fichaParaEdicao,
} from "@/components/checklist/FichaTecnicaForm";
import ExcluirOp from "@/components/checklist/ExcluirOp";
import EnderecoRede from "@/components/checklist/EnderecoRede";
import HistoricoCorrecoes from "@/components/checklist/HistoricoCorrecoes";
import ImagensChecklist from "@/components/checklist/ImagensChecklist";
import AlteracoesDaOp from "@/components/alteracoes/AlteracoesDaOp";
import AprovacaoCliente from "@/components/checklist/AprovacaoCliente";
import ServicosRealizar from "@/components/checklist/ServicosRealizar";
import MasterDataMultiSelect from "@/components/ui/MasterDataMultiSelect";
import OrcadoJdf from "@/components/checklist/OrcadoJdf";
import PreflightArquivo from "@/components/checklist/PreflightArquivo";
import PainelPendencia from "@/components/pendencia/PainelPendencia";
import { Selo, cartaoStyle } from "@/components/ui/form";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  useAlterarServicos,
  useAssumir,
  useAvisosEnviados,
  useChecklist,
  useLiberar,
  useOpExcluida,
  usePresencaOp,
} from "@/lib/hooks";
import { STATUS_CHECKLIST, dataHora } from "@/lib/rotulos";
import type { ChecklistDetalhe, Rodada } from "@/lib/types";

export default function ChecklistDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preencher?: string }>;
}) {
  const { id } = use(params);
  const { preencher } = use(searchParams);
  const { data: checklist, isLoading, error } = useChecklist(id);
  // apagada por alguém com esta tela aberta (ou link de OP que não existe mais)
  const excluida = useOpExcluida(id);
  const naoExiste = !!excluida || (error instanceof ApiError && error.status === 404);

  return (
    <AppShell
      title={checklist ? `OP ${checklist.referencia}` : "Checklist"}
      acoes={
        checklist && (
          <Link
            href={`/linha-tempo?op=${encodeURIComponent(checklist.referencia)}&id=${checklist.id}`}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px]"
            style={{ border: "1px solid var(--border)", color: "var(--text-2)" }}
          >
            <i className="ri-time-line" /> Linha do tempo
          </Link>
        )
      }
    >
      {isLoading && <p style={{ color: "var(--text-3)" }}>Carregando...</p>}
      {naoExiste && (
        <div
          className="p-6 rounded-lg text-center space-y-2 max-w-lg mx-auto mt-8"
          style={cartaoStyle}
          data-testid="op-excluida"
        >
          <i
            className="ri-delete-bin-line text-3xl"
            style={{ color: "var(--c-err)" }}
          />
          <p
            className="text-[15px] font-semibold"
            style={{ color: "var(--text-1)" }}
          >
            {excluida
              ? `A OP ${excluida.referencia} foi excluída por ${excluida.por}`
              : "Esta OP não existe mais"}
          </p>
          <p className="text-[12px]" style={{ color: "var(--text-2)" }}>
            O que não tinha sido salvo se perdeu. O registro fica na linha do
            tempo e na auditoria.
          </p>
          <Link
            href="/checklists"
            className="inline-block text-[13px]"
            style={{ color: "var(--accent)" }}
          >
            Ver todas as OPs
          </Link>
        </div>
      )}
      {error && !naoExiste && (
        <p style={{ color: "var(--c-err)" }}>{error.message}</p>
      )}
      {checklist && !naoExiste && (
        <Conteudo
          checklist={checklist}
          abrirPreenchimento={preencher === "1"}
        />
      )}
    </AppShell>
  );
}

function Conteudo({
  checklist,
  abrirPreenchimento,
}: {
  checklist: ChecklistDetalhe;
  abrirPreenchimento: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const assumir = useAssumir();
  const liberar = useLiberar();
  const aberta = checklist.rodadas.find((r) => !r.concluidaEm);
  const minha = !!aberta && aberta.responsavel?.id === user?.id;
  // vindo da fila (?preencher=1) abre assim que os dados mostram que a OP é minha — o cache
  // pode chegar antes do "assumir" refletir, por isso é derivado e não estado inicial
  const [abriu, setAbriu] = useState(false);
  const [fechou, setFechou] = useState(false);
  const preenchendo =
    !!aberta && (abriu || (abrirPreenchimento && minha && !fechou));
  const setPreenchendo = (v: boolean) =>
    v ? setAbriu(true) : (setAbriu(false), setFechou(true));
  const [corrigindo, setCorrigindo] = useState(false);
  const ultima = checklist.rodadas[checklist.rodadas.length - 1];
  usePresencaOp(checklist.id, preenchendo || corrigindo);
  const [vendoId, setVendoId] = useState<string | null>(null);
  const vendo =
    checklist.rodadas.find((r) => r.id === vendoId) ??
    checklist.rodadas[checklist.rodadas.length - 1];
  const pendencias = [...checklist.pendencias].reverse();
  const podeDevolver =
    !!aberta?.responsavel &&
    (minha || user?.role === "ADMIN" || user?.role === "GESTOR");

  const erro = (padrao: string) => (err: unknown) =>
    toast.error(err instanceof ApiError ? err.message : padrao);
  const [excluindo, setExcluindo] = useState(false);
  const podeExcluir = user?.role === "ADMIN" || user?.role === "GESTOR";
  // ficha salva, para o comparativo com o orçado (sem ficha ainda: compara só os dados da OP)
  const fichaSalva = useMemo(
    () => (checklist.ficha ? fichaParaEdicao(checklist.ficha) : null),
    [checklist.ficha],
  );

  function fecharPreenchimento() {
    setPreenchendo(false);
    router.replace(`/checklists/${checklist.id}`);
  }

  return (
    <div className="space-y-4">
      <Cabecalho
        checklist={checklist}
        onCorrigir={
          checklist.podeCorrigir && !aberta
            ? () => setCorrigindo(true)
            : undefined
        }
        onExcluir={podeExcluir ? () => setExcluindo(true) : undefined}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <section className="lg:col-span-2 space-y-3">
          {aberta && (
            <div
              className="p-3 rounded-lg flex items-center justify-between gap-3"
              style={{ ...cartaoStyle, borderColor: "var(--accent)" }}
              data-testid="rodada-aberta"
            >
              <div className="text-[12px]" style={{ color: "var(--text-2)" }}>
                <b style={{ color: "var(--text-1)" }}>
                  {aberta.numero > 1
                    ? `Revisão (rodada ${aberta.numero})`
                    : "Aguardando conferência"}
                </b>{" "}
                · fila de {aberta.setor.name}
                <div className="text-[11px]" style={{ color: "var(--text-3)" }}>
                  {aberta.responsavel
                    ? `Com ${aberta.responsavel.name}${aberta.assumidaEm ? ` desde ${dataHora(aberta.assumidaEm)}` : ""}`
                    : "Disponível — nenhum operador assumiu"}
                  {aberta.numero > 1 && aberta.motivo && ` · ${aberta.motivo}`}
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                {podeDevolver && (
                  <button
                    onClick={() =>
                      liberar.mutate(
                        { id: checklist.id },
                        {
                          onSuccess: () => toast.success("Devolvido à fila"),
                          onError: erro("Erro ao devolver"),
                        },
                      )
                    }
                    className="px-3 py-1.5 rounded-md text-[12px]"
                    style={{
                      color: "var(--text-2)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    Devolver à fila
                  </button>
                )}
                {checklist.podePreencher && !aberta.responsavel && (
                  <button
                    onClick={() =>
                      assumir.mutate(
                        { id: checklist.id },
                        {
                          onSuccess: () => setPreenchendo(true),
                          onError: erro("Não foi possível assumir"),
                        },
                      )
                    }
                    className="px-3 py-1.5 rounded-md text-[12px] font-semibold"
                    style={{ background: "var(--accent)", color: "#00131c" }}
                  >
                    <i className="ri-hand-coin-line" /> Assumir e preencher
                  </button>
                )}
                {minha && (
                  <button
                    onClick={() => setPreenchendo(true)}
                    className="px-3 py-1.5 rounded-md text-[12px] font-semibold"
                    style={{ background: "var(--accent)", color: "#00131c" }}
                  >
                    <i className="ri-edit-2-line" /> Preencher checklist
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="rounded-lg" style={cartaoStyle}>
            <div className="flex items-center gap-1 px-3 pt-3 flex-wrap">
              {checklist.rodadas.map((r) => {
                const ativo = r.id === vendo.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => setVendoId(r.id)}
                    className="px-2.5 py-1 rounded-md text-[12px] flex items-center gap-1"
                    style={{
                      background: ativo ? "var(--accent-dim)" : "transparent",
                      color: ativo ? "var(--accent)" : "var(--text-3)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {!r.concluidaEm && <i className="ri-time-line" />}
                    Rodada {r.numero}
                  </button>
                );
              })}
            </div>
            <div className="p-3">
              <CabecalhoRodada rodada={vendo} />
              <FichaDaRodada checklist={checklist} rodada={vendo} />
              {checklist.versao.itens.length > 0 && (
                <div className="mt-4">
                  <h3
                    className="text-[11px] font-bold uppercase tracking-widest mb-2"
                    style={{ color: "var(--accent)" }}
                  >
                    Conferência
                  </h3>
                  <ChecklistFields
                    items={checklist.versao.itens}
                    values={Object.fromEntries(
                      vendo.respostas.map((r) => [r.itemId, r.valor]),
                    )}
                    setValue={() => undefined}
                    orcados={Object.fromEntries(
                      vendo.respostas
                        .filter((r) => r.valorOrcado)
                        .map((r) => [r.itemId, r.valorOrcado]),
                    )}
                    readOnly
                  />
                </div>
              )}
            </div>
          </div>

          <HistoricoCorrecoes correcoes={checklist.correcoes ?? []} />
          <AlteracoesDaOp checklist={checklist} />
          <OrcadoJdf
            checklistId={checklist.id}
            clienteNome={checklist.client.name}
            ficha={fichaSalva}
          />
          <PreflightArquivo checklistId={checklist.id} />
          <ImagensChecklist
            checklistId={checklist.id}
            elementos={checklist.ficha?.elements.map((e) => e.nome)}
          />
        </section>

        <aside className="space-y-3">
          <AprovacaoCliente checklist={checklist} />
          {pendencias.length === 0 && (
            <div
              className="p-3 rounded-lg text-[12px]"
              style={{ ...cartaoStyle, color: "var(--text-3)" }}
            >
              <i className="ri-shield-check-line" /> Ao concluir o checklist,
              ele vai automaticamente para conferência do{" "}
              <b>{checklist.versao.modelo.setorPendencia.name}</b>.
            </div>
          )}
          {pendencias.map((p) => (
            <PainelPendencia key={p.id} pendencia={p} checklist={checklist} />
          ))}
          <AvisosEnviados checklistId={checklist.id} />
        </aside>
      </div>

      {excluindo && (
        <ExcluirOp
          id={checklist.id}
          referencia={checklist.referencia}
          onClose={() => setExcluindo(false)}
          onExcluida={() => router.replace("/checklists")}
        />
      )}
      {preenchendo && aberta && (
        <ChecklistFillModal
          checklist={checklist}
          rodada={aberta}
          onDone={fecharPreenchimento}
          onCancel={fecharPreenchimento}
        />
      )}
      {corrigindo && ultima && !aberta && (
        <ChecklistFillModal
          checklist={checklist}
          rodada={ultima}
          corrigir
          onDone={() => setCorrigindo(false)}
          onCancel={() => setCorrigindo(false)}
        />
      )}
    </div>
  );
}

function Cabecalho({
  checklist,
  onCorrigir,
  onExcluir,
}: {
  checklist: ChecklistDetalhe;
  /** ficha concluída e quem vê pode corrigir (preenchida errado, arquivo novo…) */
  onCorrigir?: () => void;
  onExcluir?: () => void;
}) {
  const info = (rotulo: string, valor: React.ReactNode) => (
    <div className="min-w-0">
      <div
        className="text-[10px] font-bold uppercase tracking-wider"
        style={{ color: "var(--text-3)" }}
      >
        {rotulo}
      </div>
      <div className="text-[13px]" style={{ color: "var(--text-1)" }}>
        {valor || "—"}
      </div>
    </div>
  );
  const valor = checklist.orcamentoValor
    ? Number(checklist.orcamentoValor).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })
    : null;
  return (
    <div className="p-4 rounded-lg" style={cartaoStyle}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <Link
            href="/checklists"
            className="text-[11px]"
            style={{ color: "var(--text-3)" }}
          >
            <i className="ri-arrow-left-line" /> Checklists
          </Link>
          <div
            className="text-[18px] font-semibold"
            style={{ color: "var(--text-1)" }}
          >
            OP {checklist.referencia}
          </div>
          <EnderecoRede caminho={checklist.enderecoRede} />
          {checklist.descricao && (
            <p className="text-[12px] mt-1" style={{ color: "var(--text-2)" }}>
              {checklist.descricao}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2 shrink-0">
          <Selo rotulo={STATUS_CHECKLIST[checklist.status]} />
          {onCorrigir && (
            <button
              type="button"
              onClick={onCorrigir}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium"
              style={{
                background: "var(--c-warn-dim)",
                color: "var(--c-warn)",
                border: "1px solid var(--border)",
              }}
            >
              <i className="ri-edit-box-line" /> Corrigir ficha
            </button>
          )}
          {onExcluir && (
            <button
              type="button"
              onClick={onExcluir}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium"
              style={{
                background: "var(--c-err-dim)",
                color: "var(--c-err)",
                border: "1px solid var(--border)",
              }}
            >
              <i className="ri-delete-bin-line" /> Excluir OP
            </button>
          )}
          {checklist.lastNotifiedAt && (
            <span className="text-[10px]" style={{ color: "var(--text-3)" }}>
              avisado {dataHora(checklist.lastNotifiedAt)} ·{" "}
              {checklist.lastNotifiedChannel === "EMAIL"
                ? "e-mail"
                : "WhatsApp"}
            </span>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {info("Cliente", checklist.client.name)}
        {info(
          "Checklist",
          `${checklist.versao.modelo.nome} (v${checklist.versao.numero})`,
        )}
        {info(
          "Orçamento",
          [checklist.orcamentoNumero, valor].filter(Boolean).join(" · "),
        )}
        {info("Recebido por", checklist.criadoPor.name)}
        {info("Recebido em", dataHora(checklist.criadoEm))}
      </div>
      <OQueRealizar checklist={checklist} />
    </div>
  );
}

/** "O que realizar" (definido na recepção) — quem abriu a OP, Admin ou Gestor ajusta. */
function OQueRealizar({ checklist }: { checklist: ChecklistDetalhe }) {
  const { user } = useAuth();
  const alterar = useAlterarServicos(checklist.id);
  const [editando, setEditando] = useState<string[] | null>(null);
  const pode =
    user?.role === "ADMIN" ||
    user?.role === "GESTOR" ||
    user?.id === checklist.criadoPor.id;

  function salvar() {
    if (!editando) return;
    alterar.mutate(editando, {
      onSuccess: () => {
        toast.success("O que realizar atualizado");
        setEditando(null);
      },
      onError: (err) =>
        toast.error(err instanceof ApiError ? err.message : "Erro ao salvar"),
    });
  }

  return (
    <div
      className="mt-3 pt-3 flex items-start gap-3"
      style={{ borderTop: "1px solid var(--border)" }}
    >
      <div
        className="text-[10px] font-bold uppercase tracking-wider shrink-0 pt-1"
        style={{ color: "var(--text-3)" }}
      >
        O que realizar
      </div>
      {editando ? (
        <div className="flex-1 min-w-0 space-y-2">
          <MasterDataMultiSelect
            category="SERVICO"
            label="O que realizar"
            semRotulo
            values={editando}
            onChange={setEditando}
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={salvar}
              disabled={alterar.isPending}
              className="px-3 py-1 rounded-md text-[11px] font-medium"
              style={{ background: "var(--accent)", color: "#00131c" }}
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setEditando(null)}
              className="px-3 py-1 rounded-md text-[11px]"
              style={{
                color: "var(--text-2)",
                border: "1px solid var(--border)",
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-w-0 flex items-start gap-2 flex-wrap">
          <ServicosRealizar checklist={checklist} />
          {pode && (
            <button
              type="button"
              onClick={() => setEditando(checklist.servicosIds)}
              aria-label="Alterar o que realizar"
              className="text-[11px]"
              style={{ color: "var(--accent)" }}
            >
              <i className="ri-pencil-line" /> alterar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Ficha da rodada em leitura: concluída = a cópia guardada na conclusão; aberta = a atual. */
function FichaDaRodada({
  checklist,
  rodada,
}: {
  checklist: ChecklistDetalhe;
  rodada: Rodada;
}) {
  const ficha = rodada.concluidaEm ? rodada.fichaSnapshot : checklist.ficha;
  if (!ficha) {
    return (
      <p
        className="text-[12px] p-3 rounded-md"
        style={{ background: "var(--bg-2)", color: "var(--text-3)" }}
      >
        <i className="ri-file-list-3-line" /> Ficha técnica ainda não
        preenchida.
      </p>
    );
  }
  return (
    <FichaTecnicaForm
      value={fichaParaEdicao(ficha)}
      onChange={() => undefined}
      readOnly
      enderecoRede={checklist.enderecoRede}
      aviso={{
        checklistId: checklist.id,
        op: checklist.referencia,
        client: checklist.client,
      }}
    />
  );
}

function CabecalhoRodada({ rodada }: { rodada: Rodada }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
      <span className="text-[12px]" style={{ color: "var(--text-2)" }}>
        <b style={{ color: "var(--text-1)" }}>{rodada.setor.name}</b> · entrou
        na fila {dataHora(rodada.iniciadaEm)}
        {rodada.concluidaEm
          ? ` · concluída ${dataHora(rodada.concluidaEm)} por ${rodada.concluidaPor?.name ?? "—"}`
          : " · aguardando preenchimento"}
      </span>
      {rodada.motivo && (
        <span
          className="text-[11px] px-2 py-0.5 rounded-md"
          style={{ background: "var(--bg-2)", color: "var(--text-2)" }}
        >
          {rodada.motivo}
        </span>
      )}
    </div>
  );
}

function AvisosEnviados({ checklistId }: { checklistId: string }) {
  const { data } = useAvisosEnviados(checklistId);
  if (!data?.length) return null;
  return (
    <div className="p-3 rounded-lg" style={cartaoStyle}>
      <div
        className="text-[12px] font-semibold mb-2"
        style={{ color: "var(--text-1)" }}
      >
        <i className="ri-chat-history-line" /> Avisos ao cliente
      </div>
      <div className="space-y-2">
        {data.map((a) => (
          <div
            key={a.id}
            className="text-[11px]"
            style={{ color: "var(--text-2)" }}
          >
            <div style={{ color: "var(--text-3)" }}>
              <i
                className={
                  a.action === "CLIENT_NOTIFIED_EMAIL"
                    ? "ri-mail-line"
                    : "ri-whatsapp-line"
                }
              />{" "}
              {dataHora(a.createdAt)} · {a.actorName}
              {typeof a.entitySnapshot?.contact === "string" &&
                ` → ${a.entitySnapshot.contact}`}
            </div>
            {typeof a.entitySnapshot?.message === "string" && (
              <p className="whitespace-pre-wrap mt-0.5">
                {a.entitySnapshot.message}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
