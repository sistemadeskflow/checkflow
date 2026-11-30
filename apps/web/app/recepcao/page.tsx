"use client";

import { useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import MasterDataMultiSelect from "@/components/ui/MasterDataMultiSelect";
import RegistrarAlteracao from "@/components/alteracoes/RegistrarAlteracao";
import { ApiError } from "@/lib/api";
import { useAbrirOp, useClients, useModelos, useSettings } from "@/lib/hooks";
import { montarPastaTrabalho } from "@/lib/pasta-trabalho";

const inputStyle = {
  background: "var(--bg-2)",
  border: "1px solid var(--border)",
  color: "var(--text-1)",
};
const rotuloClasse = "block text-[11px] font-semibold uppercase mb-1";

const formularioVazio = () => ({
  referencia: "",
  clientId: "",
  enderecoRede: "",
  modeloId: "",
  descricao: "",
  servicosIds: [] as string[],
});
type Formulario = ReturnType<typeof formularioVazio>;

/** Recepção (mesmo layout do Deskflow): nº da OP, cliente e endereço de rede. O checklist
 * vai para a fila do setor que confere, onde um operador disponível assume. */
export default function RecepcaoPage() {
  const [form, setForm] = useState(formularioVazio);
  const [ultima, setUltima] = useState<{
    id: string;
    referencia: string;
  } | null>(null);
  const { data: clients } = useClients({ activeOnly: true });
  const { data: modelos } = useModelos(true);
  const abrir = useAbrirOp();
  const { data: settings } = useSettings();
  // endereço montado com a pasta-base (Configurações › Geral) + nº da OP, até a pessoa editar
  const [enderecoManual, setEnderecoManual] = useState(false);
  const enderecoAuto = montarPastaTrabalho(settings?.pastaTrabalhos, form.referencia);
  const endereco = enderecoManual ? form.enderecoRede : enderecoAuto;

  function set<K extends keyof Formulario>(key: K, value: Formulario[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    abrir.mutate(
      {
        referencia: form.referencia,
        clientId: form.clientId,
        enderecoRede: endereco,
        modeloId: form.modeloId || undefined,
        descricao: form.descricao || undefined,
        servicosIds: form.servicosIds,
      },
      {
        onSuccess: (criado) => {
          toast.success(
            `OP ${criado.referencia} enviada para a fila de checklist`,
          );
          setUltima({ id: criado.id, referencia: criado.referencia });
          setForm(formularioVazio());
          setEnderecoManual(false);
        },
        onError: (err) =>
          toast.error(
            err instanceof ApiError ? err.message : "Erro ao abrir OP",
          ),
      },
    );
  }

  return (
    <AppShell title="Recepção">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start max-w-[1400px]">
        <div>
          <form
            onSubmit={enviar}
            className="rounded-lg p-5 space-y-4"
            style={{
              background: "var(--bg-1)",
              border: "1px solid var(--border)",
            }}
          >
            <div>
              <h2
                className="text-[15px] font-semibold"
                style={{ color: "var(--text-1)" }}
              >
                Nova Ordem de Produção
              </h2>
              <p
                className="text-[12px] mt-0.5"
                style={{ color: "var(--text-3)" }}
              >
                Formato, páginas, cores, acabamentos e modo de aprovação são
                preenchidos no Check-List Pré-Impressão pelo operador que
                assumir a OP na fila.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="op"
                  className={rotuloClasse}
                  style={{ color: "var(--text-3)" }}
                >
                  Nº da OP *
                </label>
                <input
                  id="op"
                  required
                  value={form.referencia}
                  onChange={(e) => set("referencia", e.target.value)}
                  placeholder="Ex: P25602 · OP25601 · R25001"
                  className="w-full px-3 py-2 rounded-md text-[13px] outline-none"
                  style={inputStyle}
                />
                <p
                  className="text-[10px] mt-1"
                  style={{ color: "var(--text-3)" }}
                >
                  Use o código da sua OP (qualquer formato)
                </p>
              </div>
              <div>
                <label
                  htmlFor="cliente"
                  className={rotuloClasse}
                  style={{ color: "var(--text-3)" }}
                >
                  Cliente *
                </label>
                <select
                  id="cliente"
                  required
                  value={form.clientId}
                  onChange={(e) => set("clientId", e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-[13px] outline-none"
                  style={inputStyle}
                >
                  <option value="">Selecione o cliente...</option>
                  {clients?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <p
                  className="text-[10px] mt-1"
                  style={{ color: "var(--text-3)" }}
                >
                  <Link
                    href="/configuracoes/clientes"
                    style={{ color: "var(--accent)" }}
                  >
                    Cliente novo? Cadastre em Configurações → Clientes
                  </Link>
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="rede"
                className={rotuloClasse}
                style={{ color: "var(--text-3)" }}
              >
                Endereço de rede *
              </label>
              <input
                id="rede"
                required
                minLength={3}
                value={endereco}
                onChange={(e) => {
                  // apagou tudo: volta a montar sozinho
                  setEnderecoManual(e.target.value.trim() !== "");
                  set("enderecoRede", e.target.value);
                }}
                placeholder={
                  settings?.pastaTrabalhos
                    ? "Digite o nº da OP — o endereço se monta sozinho"
                    : "\\\\servidor\\trabalhos\\R25001"
                }
                className="w-full px-3 py-2 rounded-md text-[13px] outline-none font-mono"
                style={inputStyle}
              />
              <p
                className="text-[10px] mt-1"
                style={{ color: "var(--text-3)" }}
              >
                {settings?.pastaTrabalhos && !enderecoManual
                  ? "Montado com a pasta-base de Configurações › Geral + nº da OP — pode editar se este trabalho estiver em outro lugar"
                  : "Pasta onde estão os arquivos do trabalho — o operador copia daqui para abrir no Explorer"}
                {settings?.pastaTrabalhos && enderecoManual && (
                  <button
                    type="button"
                    onClick={() => setEnderecoManual(false)}
                    className="ml-1 underline"
                    style={{ color: "var(--accent)" }}
                  >
                    usar a pasta-base
                  </button>
                )}
              </p>
            </div>

            {modelos && modelos.length > 1 && (
              <div>
                <label
                  htmlFor="modelo"
                  className={rotuloClasse}
                  style={{ color: "var(--text-3)" }}
                >
                  Checklist *
                </label>
                <select
                  id="modelo"
                  required
                  value={form.modeloId}
                  onChange={(e) => set("modeloId", e.target.value)}
                  className="w-full px-3 py-2 rounded-md text-[13px] outline-none"
                  style={inputStyle}
                >
                  <option value="">Selecione o checklist...</option>
                  {modelos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div data-testid="servicos-recepcao">
              <span className={rotuloClasse} style={{ color: "var(--text-3)" }}>
                O que realizar
              </span>
              <MasterDataMultiSelect
                category="SERVICO"
                label="O que realizar"
                semRotulo
                values={form.servicosIds}
                onChange={(ids) => set("servicosIds", ids)}
              />
              <p
                className="text-[10px] mt-1"
                style={{ color: "var(--text-3)" }}
              >
                Prova, prova Epson, prova montada, aprovação virtual (InSite)… —
                marque quantas precisar. Opção nova: digite em
                &quot;Novo...&quot; ou cadastre em{" "}
                <Link
                  href="/configuracoes/banco-mestre"
                  style={{ color: "var(--accent)" }}
                >
                  Banco Mestre › Serviços / Provas
                </Link>
              </p>
            </div>

            <div>
              <label
                htmlFor="obs"
                className={rotuloClasse}
                style={{ color: "var(--text-3)" }}
              >
                Observações (opcional)
              </label>
              <textarea
                id="obs"
                value={form.descricao}
                maxLength={500}
                onChange={(e) => set("descricao", e.target.value)}
                placeholder="Ex: arquivo enviado por e-mail, cliente pediu prova..."
                rows={3}
                className="w-full px-3 py-2 rounded-md text-[13px] outline-none resize-none"
                style={inputStyle}
              />
              <p
                className="text-[10px] mt-1"
                style={{ color: "var(--text-3)" }}
              >
                {form.descricao.length}/500 caracteres
              </p>
            </div>

            <div
              className="flex items-start gap-2 p-3 rounded-md text-[12px]"
              style={{
                background: "var(--accent-dim)",
                color: "var(--text-2)",
              }}
            >
              <i
                className="ri-information-line shrink-0 mt-0.5"
                style={{ color: "var(--accent)" }}
              />
              <span>
                A OP entra na{" "}
                <strong style={{ color: "var(--text-1)" }}>
                  Fila de checklists
                </strong>
                ; o primeiro operador disponível assume e confere o arquivo. O
                orçado virá do JDF.
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={abrir.isPending}
                className="px-5 py-2 rounded-md text-[13px] font-semibold"
                style={{ background: "var(--accent)", color: "#00131c" }}
              >
                Abrir OP
              </button>
            </div>
          </form>

          {ultima && (
            <div
              className="mt-4 p-3 rounded-md flex items-center justify-between text-[12px]"
              style={{
                background: "var(--bg-2)",
                border: "1px solid var(--border)",
                color: "var(--text-2)",
              }}
            >
              <span>
                OP{" "}
                <strong style={{ color: "var(--text-1)" }}>
                  {ultima.referencia}
                </strong>{" "}
                criada — aguardando operador na fila.
              </span>
              <Link
                href={`/checklists/${ultima.id}`}
                style={{ color: "var(--accent)" }}
              >
                Ver OP →
              </Link>
            </div>
          )}
        </div>
        <RegistrarAlteracao />
      </div>
    </AppShell>
  );
}
