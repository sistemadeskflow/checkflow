"use client";

import MasterDataSelect from "@/components/ui/MasterDataSelect";
import CoresFrenteVerso from "@/components/ui/CoresFrenteVerso";
import NotifyClientButtons from "@/components/NotifyClientButtons";
import EnderecoRede from "./EnderecoRede";
import LerDoArquivo from "./LerDoArquivo";
import type {
  Client,
  FichaTecnica,
  RelevoTipo,
  SimNao,
  TipoElemento,
} from "@/lib/types";

/**
 * Ficha técnica — o "Check-List Pré-Impressão" do Deskflow (TechnicalSheetForm), com os
 * mesmos blocos: Dados Técnicos (com Elementos do Trabalho dinâmicos: Capa, Miolo, …),
 * Acabamentos Especiais, Modo de Aprovação, Observações e Assinaturas. Componente
 * controlado: quem usa guarda o estado (`FichaEdicao`) e decide quando salvar.
 */

const inputStyle = {
  background: "var(--bg-2)",
  border: "1px solid var(--border)",
  color: "var(--text-1)",
};

/** Elemento em edição — `key` é só de UI, nunca vai à API (salvar substitui a lista inteira). */
export interface EditableElement {
  key: string;
  nome: string;
  tipo: TipoElemento;
  larguraMm?: number;
  alturaMm?: number;
  abertoLarguraMm?: number;
  abertoAlturaMm?: number;
  sangriaMm?: number;
  paginas?: number;
  coresFrenteIds: string[];
  coresVersoIds: string[];
  observacao?: string;
}

export type DadosFicha = Omit<Partial<FichaTecnica>, "id" | "elements">;

export interface FichaEdicao {
  data: DadosFicha;
  elements: EditableElement[];
}

let elementKeySeq = 0;
function newElementKey() {
  elementKeySeq += 1;
  return `novo-${Date.now()}-${elementKeySeq}`;
}

const EMPTY: DadosFicha = {
  pantone: false,
  verniz: false,
  hotStamping: false,
  brilho: false,
  relevo: "NENHUM",
  modoInsite: false,
  modoProvaCor: false,
  modoProvaMontada: false,
  modoPrototipo: false,
  modoPPS: false,
  provasTubarao: false,
};

/** Ficha salva → estado de edição. Sem ficha ainda: começa com Capa + Miolo (igual ao Deskflow). */
export function fichaParaEdicao(
  ficha: FichaTecnica | null | undefined,
): FichaEdicao {
  if (!ficha) {
    return {
      data: { ...EMPTY },
      elements: [
        {
          key: newElementKey(),
          nome: "Capa",
          tipo: "FOLHA",
          coresFrenteIds: [],
          coresVersoIds: [],
        },
        {
          key: newElementKey(),
          nome: "Miolo",
          tipo: "CADERNO",
          coresFrenteIds: [],
          coresVersoIds: [],
        },
      ],
    };
  }
  // só os campos da ficha — o que vem do servidor (id, datas…) não volta no PUT
  const {
    id: _id,
    elements,
    updatedAt: _u,
    checklistId: _c,
    ...data
  } = ficha as FichaTecnica & { updatedAt?: string; checklistId?: string };
  return {
    data: { ...EMPTY, ...data },
    elements: elements.map((el) => ({
      key: el.id ?? newElementKey(),
      nome: el.nome,
      tipo: el.tipo,
      larguraMm: el.larguraMm ?? undefined,
      alturaMm: el.alturaMm ?? undefined,
      abertoLarguraMm: el.abertoLarguraMm ?? undefined,
      abertoAlturaMm: el.abertoAlturaMm ?? undefined,
      sangriaMm: el.sangriaMm ?? undefined,
      paginas: el.paginas ?? undefined,
      coresFrenteIds: el.coresFrenteIds,
      coresVersoIds: el.coresVersoIds,
      observacao: el.observacao ?? undefined,
    })),
  };
}

/** Estado de edição → corpo do PUT /checklists/:id/ficha. Campo apagado vai como `null`
 * (senão o servidor manteria o valor antigo). */
export function edicaoParaEnvio({
  data,
  elements,
}: FichaEdicao): Record<string, unknown> {
  const campos = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, v === undefined ? null : v]),
  );
  return {
    ...campos,
    elements: elements.map(({ key: _key, ...el }) => ({
      ...el,
      nome: el.nome.trim() || "Elemento",
    })),
  };
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        className="block text-[11px] mb-1"
        style={{ color: "var(--text-3)" }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
      style={inputStyle}
    />
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      className="flex items-center gap-2 text-[12px]"
      style={{ color: "var(--text-2)" }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function SimNaoToggle({
  value,
  onChange,
}: {
  value?: SimNao | null;
  onChange: (v: SimNao | undefined) => void;
}) {
  return (
    <div className="flex gap-1.5">
      {(["SIM", "NAO"] as const).map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(value === v ? undefined : v)}
          className="px-2.5 py-1 rounded text-[10px] font-medium uppercase"
          style={{
            background: value === v ? "var(--accent-dim)" : "var(--bg-2)",
            color: value === v ? "var(--accent)" : "var(--text-3)",
            border: "1px solid var(--border)",
          }}
        >
          {v === "SIM" ? "Sim" : "Não"}
        </button>
      ))}
    </div>
  );
}

function numberInputProps(
  value: number | null | undefined,
  onChange: (v: number | undefined) => void,
  label?: string,
) {
  return {
    type: "number" as const,
    "aria-label": label,
    value: value ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      onChange(e.target.value ? Number(e.target.value) : undefined),
    className: "w-full px-2 py-1.5 rounded-md text-[12px] outline-none",
    style: inputStyle,
  };
}

function ElementCard({
  element,
  index,
  total,
  formatoFechadoLarg,
  formatoFechadoAlt,
  formatoAbertoLarg,
  formatoAbertoAlt,
  readOnly,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
}: {
  element: EditableElement;
  index: number;
  total: number;
  formatoFechadoLarg?: number | null;
  formatoFechadoAlt?: number | null;
  formatoAbertoLarg?: number | null;
  formatoAbertoAlt?: number | null;
  readOnly?: boolean;
  onChange: (patch: Partial<EditableElement>) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  // em branco = herda o formato da ficha (aparece como placeholder)
  const herda = !!(formatoFechadoLarg && formatoFechadoAlt);
  const herdaAberto = !!(formatoAbertoLarg && formatoAbertoAlt);
  return (
    <div
      data-elemento={element.nome}
      className="rounded-md p-3 space-y-2.5"
      style={{ background: "var(--bg-2)", border: "1px solid var(--border)" }}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <TextInput
            label="Nome do elemento"
            value={element.nome}
            onChange={(v) => onChange({ nome: v })}
            placeholder="Ex.: Capa, Miolo, Marcador, Postal"
          />
        </div>
        <div className="flex gap-1">
          {(["FOLHA", "CADERNO"] as TipoElemento[]).map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => onChange({ tipo: tp })}
              className="px-2 py-1.5 rounded text-[10px] font-medium whitespace-nowrap"
              style={{
                background:
                  element.tipo === tp ? "var(--accent-dim)" : "var(--bg-1)",
                color: element.tipo === tp ? "var(--accent)" : "var(--text-3)",
                border: "1px solid var(--border)",
              }}
            >
              {tp === "FOLHA" ? "Folha única" : "Bloco paginado"}
            </button>
          ))}
        </div>
        {!readOnly && (
          <div className="flex gap-1">
            <button
              type="button"
              title="Mover para cima"
              disabled={index === 0}
              onClick={onMoveUp}
              style={{ color: "var(--text-3)", opacity: index === 0 ? 0.3 : 1 }}
            >
              <i className="ri-arrow-up-s-line" />
            </button>
            <button
              type="button"
              title="Mover para baixo"
              disabled={index === total - 1}
              onClick={onMoveDown}
              style={{
                color: "var(--text-3)",
                opacity: index === total - 1 ? 0.3 : 1,
              }}
            >
              <i className="ri-arrow-down-s-line" />
            </button>
            <button
              type="button"
              title="Remover elemento"
              aria-label={`Remover elemento ${element.nome}`}
              onClick={onRemove}
              style={{ color: "var(--text-3)" }}
            >
              <i className="ri-delete-bin-line" />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Field label="Formato aberto (mm)">
          <div className="flex items-center gap-1.5">
            <input
              {...numberInputProps(
                element.abertoLarguraMm,
                (v) => onChange({ abertoLarguraMm: v }),
                `Formato aberto largura ${element.nome}`,
              )}
              placeholder={herdaAberto ? String(formatoAbertoLarg) : "Larg."}
            />
            <span style={{ color: "var(--text-3)" }}>×</span>
            <input
              {...numberInputProps(
                element.abertoAlturaMm,
                (v) => onChange({ abertoAlturaMm: v }),
                `Formato aberto altura ${element.nome}`,
              )}
              placeholder={herdaAberto ? String(formatoAbertoAlt) : "Alt."}
            />
          </div>
        </Field>
        <Field label="Formato fechado (mm)">
          <div className="flex items-center gap-1.5">
            <input
              {...numberInputProps(element.larguraMm, (v) =>
                onChange({ larguraMm: v }),
              )}
              placeholder={herda ? String(formatoFechadoLarg) : "Larg."}
            />
            <span style={{ color: "var(--text-3)" }}>×</span>
            <input
              {...numberInputProps(element.alturaMm, (v) =>
                onChange({ alturaMm: v }),
              )}
              placeholder={herda ? String(formatoFechadoAlt) : "Alt."}
            />
          </div>
        </Field>
        <Field label="Páginas">
          <input
            {...numberInputProps(
              element.paginas,
              (v) => onChange({ paginas: v }),
              `Páginas ${element.nome}`,
            )}
          />
        </Field>
      </div>

      <CoresFrenteVerso
        label="Cores"
        frente={element.coresFrenteIds}
        verso={element.coresVersoIds}
        onChangeFrente={(v) => onChange({ coresFrenteIds: v })}
        onChangeVerso={(v) => onChange({ coresVersoIds: v })}
        disabled={readOnly}
      />

      <Field label="Observação">
        <TextInput
          value={element.observacao ?? ""}
          onChange={(v) => onChange({ observacao: v })}
        />
      </Field>
    </div>
  );
}

export default function FichaTecnicaForm({
  value,
  onChange,
  readOnly,
  enderecoRede,
  aviso,
  lerArquivo,
}: {
  value: FichaEdicao;
  onChange: (v: FichaEdicao) => void;
  readOnly?: boolean;
  /** OP e cliente — liga o "Avisar cliente" em Observações (ajuste/problemas no arquivo) */
  aviso?: { checklistId: string; op: string; client: Client };
  /** endereço de rede da OP (recepção) — mostrado em Dados Técnicos com o botão Abrir */
  enderecoRede?: string;
  /** id da OP — liga o "Ler do arquivo" (PitStop / Preflight+ do Prinergy) no preenchimento */
  lerArquivo?: string;
}) {
  const { data, elements } = value;

  function set<K extends keyof DadosFicha>(key: K, v: DadosFicha[K]) {
    onChange({ data: { ...data, [key]: v }, elements });
  }
  const setElements = (next: EditableElement[]) =>
    onChange({ data, elements: next });
  const updateElement = (key: string, patch: Partial<EditableElement>) =>
    setElements(
      elements.map((el) => (el.key === key ? { ...el, ...patch } : el)),
    );
  const removeElement = (key: string) =>
    setElements(elements.filter((el) => el.key !== key));
  function moveElement(key: string, dir: -1 | 1) {
    const index = elements.findIndex((el) => el.key === key);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= elements.length) return;
    const next = [...elements];
    [next[index], next[target]] = [next[target], next[index]];
    setElements(next);
  }
  const addElement = () =>
    setElements([
      ...elements,
      {
        key: newElementKey(),
        nome: "",
        tipo: "FOLHA",
        coresFrenteIds: [],
        coresVersoIds: [],
      },
    ]);
  const num = (key: keyof DadosFicha, label?: string) =>
    numberInputProps(
      data[key] as number | undefined,
      (v) => set(key, v as never),
      label,
    );

  const secao = (titulo: string, children: React.ReactNode) => (
    <div
      className="rounded-lg p-4"
      style={{ background: "var(--bg-1)", border: "1px solid var(--border)" }}
    >
      <h3
        className="text-[11px] font-bold uppercase tracking-widest mb-3"
        style={{ color: "var(--accent)" }}
      >
        {titulo}
      </h3>
      {children}
    </div>
  );

  return (
    // fieldset desabilitado = leitura: todos os campos nativos travam de uma vez
    <div className="space-y-4 min-w-0">
      <fieldset disabled={readOnly} className="space-y-4 min-w-0">
        {secao(
          "Dados Técnicos",
          <div className="space-y-3">
            {/* a pasta vem da recepção (endereço de rede da OP) — aqui só mostra e abre */}
            {enderecoRede !== undefined && (
              <Field label="Pasta do trabalho (definida na recepção)">
                <div
                  className="px-2 py-1 rounded-md min-h-[30px] flex items-center"
                  style={inputStyle}
                >
                  <EnderecoRede caminho={enderecoRede} ajuda />
                </div>
              </Field>
            )}

            {lerArquivo && !readOnly && (
              <LerDoArquivo
                checklistId={lerArquivo}
                value={value}
                onChange={onChange}
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Formato Aberto (mm)">
                <div className="flex items-center gap-1.5">
                  <input {...num("formatoAbertoLarg")} placeholder="Larg." />
                  <span style={{ color: "var(--text-3)" }}>×</span>
                  <input {...num("formatoAbertoAlt")} placeholder="Alt." />
                </div>
              </Field>
              <Field label="Formato Fechado (mm)">
                <div className="flex items-center gap-1.5">
                  <input {...num("formatoFechadoLarg")} placeholder="Larg." />
                  <span style={{ color: "var(--text-3)" }}>×</span>
                  <input {...num("formatoFechadoAlt")} placeholder="Alt." />
                </div>
              </Field>
            </div>

            <MasterDataSelect
              category="ENCADERNACAO"
              label="Tipo de Encadernação"
              value={data.tipoEncadernacaoId}
              onChange={(v) => set("tipoEncadernacaoId", v)}
              disabled={readOnly}
            />

            <Field label="Total de Páginas">
              <input {...num("paginasTotal", "Total de Páginas")} />
            </Field>

            <div>
              <h4
                className="text-[11px] font-bold mb-2"
                style={{ color: "var(--text-3)" }}
              >
                Elementos do Trabalho
              </h4>
              <div className="space-y-2">
                {elements.map((el, index) => (
                  <ElementCard
                    key={el.key}
                    element={el}
                    index={index}
                    total={elements.length}
                    formatoFechadoLarg={data.formatoFechadoLarg}
                    formatoFechadoAlt={data.formatoFechadoAlt}
                    formatoAbertoLarg={data.formatoAbertoLarg}
                    formatoAbertoAlt={data.formatoAbertoAlt}
                    readOnly={readOnly}
                    onChange={(patch) => updateElement(el.key, patch)}
                    onRemove={() => removeElement(el.key)}
                    onMoveUp={() => moveElement(el.key, -1)}
                    onMoveDown={() => moveElement(el.key, 1)}
                  />
                ))}
                {elements.length === 0 && (
                  <p
                    className="text-[12px] py-2"
                    style={{ color: "var(--text-3)" }}
                  >
                    Nenhum elemento — adicione ao menos um (ex.: Capa, Miolo, ou
                    um Folheto único).
                  </p>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={addElement}
                    className="w-full py-2 rounded-md text-[12px] font-medium border border-dashed"
                    style={{
                      color: "var(--text-3)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <i className="ri-add-line mr-1" />
                    Adicionar elemento
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-6 flex-wrap">
              <Field label="Capa com Orelha?">
                <SimNaoToggle
                  value={data.capaComOrelha}
                  onChange={(v) => set("capaComOrelha", v)}
                />
              </Field>
              {data.capaComOrelha === "SIM" && (
                <>
                  <Field label="Esquerda (cm)">
                    <TextInput
                      value={data.orelhaEsquerda ?? ""}
                      onChange={(v) => set("orelhaEsquerda", v)}
                    />
                  </Field>
                  <Field label="Direita (cm)">
                    <TextInput
                      value={data.orelhaDireita ?? ""}
                      onChange={(v) => set("orelhaDireita", v)}
                    />
                  </Field>
                </>
              )}
            </div>
          </div>,
        )}

        {secao(
          "Acabamentos Especiais",
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Toggle
                label="Verniz"
                checked={!!data.verniz}
                onChange={(v) => set("verniz", v)}
              />
              {data.verniz && (
                <>
                  <MasterDataSelect
                    category="VERNIZ"
                    value={data.tipoVernizId}
                    onChange={(v) => set("tipoVernizId", v)}
                    disabled={readOnly}
                  />
                  <Field label="Local de aplicação">
                    <TextInput
                      value={data.vernizLocal ?? ""}
                      onChange={(v) => set("vernizLocal", v)}
                      placeholder="Ex.: Capa, Pág. 05"
                    />
                  </Field>
                </>
              )}
              <Toggle
                label="Hot Stamping"
                checked={!!data.hotStamping}
                onChange={(v) => set("hotStamping", v)}
              />
              {data.hotStamping && (
                <Field label="Local de aplicação">
                  <TextInput
                    value={data.hotStampingLocal ?? ""}
                    onChange={(v) => set("hotStampingLocal", v)}
                    placeholder="Ex.: Capa, Pág. 05"
                  />
                </Field>
              )}

              <Field label="Textura">
                <TextInput
                  value={data.textura ?? ""}
                  onChange={(v) => set("textura", v)}
                />
              </Field>
            </div>
            <div className="space-y-2">
              <Field label="Relevo">
                <div className="flex gap-1.5">
                  {(["NENHUM", "BAIXO", "ALTO"] as RelevoTipo[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => set("relevo", r)}
                      className="px-2.5 py-1 rounded text-[10px]"
                      style={{
                        background:
                          data.relevo === r
                            ? "var(--accent-dim)"
                            : "var(--bg-2)",
                        color:
                          data.relevo === r ? "var(--accent)" : "var(--text-3)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      {r === "NENHUM"
                        ? "Nenhum"
                        : r === "BAIXO"
                          ? "Baixo"
                          : "Alto"}
                    </button>
                  ))}
                </div>
              </Field>
              {data.relevo && data.relevo !== "NENHUM" && (
                <>
                  <MasterDataSelect
                    category="RELEVO"
                    value={data.tipoRelevoId}
                    onChange={(v) => set("tipoRelevoId", v)}
                    disabled={readOnly}
                  />
                  <Field label="Local de aplicação">
                    <TextInput
                      value={data.relevoLocal ?? ""}
                      onChange={(v) => set("relevoLocal", v)}
                      placeholder="Ex.: Capa, Pág. 05"
                    />
                  </Field>
                </>
              )}
              <Field label="Faca Especial?">
                <SimNaoToggle
                  value={data.facaEspecial}
                  onChange={(v) => set("facaEspecial", v)}
                />
              </Field>
              {data.facaEspecial === "SIM" && (
                <MasterDataSelect
                  category="FACA_ESPECIAL"
                  value={data.tipoFacaEspecialId}
                  onChange={(v) => set("tipoFacaEspecialId", v)}
                  disabled={readOnly}
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <Field label="Qtd de Peças">
                  <TextInput
                    value={data.qtdPecas ?? ""}
                    onChange={(v) => set("qtdPecas", v)}
                  />
                </Field>
                <Field label="Tamanho">
                  <TextInput
                    value={data.tamanhoAcabamento ?? ""}
                    onChange={(v) => set("tamanhoAcabamento", v)}
                  />
                </Field>
              </div>
            </div>
          </div>,
        )}

        {secao(
          "Modo de Aprovação",
          <>
            <div className="flex gap-2 flex-wrap">
              {(
                [
                  ["modoInsite", "INSITE"],
                  ["modoProvaCor", "Prova de Cor"],
                  ["modoProvaMontada", "Prova Montada"],
                  ["modoPrototipo", "Protótipo"],
                  ["modoPPS", "Prova p/ Seguir"],
                ] as [keyof DadosFicha, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => set(key, !data[key] as never)}
                  className="px-3 py-1.5 rounded-md text-[12px] font-medium"
                  style={{
                    background: data[key] ? "var(--accent-dim)" : "var(--bg-2)",
                    color: data[key] ? "var(--accent)" : "var(--text-2)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <Toggle
                label="Provas em: Tubarão"
                checked={!!data.provasTubarao}
                onChange={(v) => set("provasTubarao", v)}
              />
            </div>
          </>,
        )}
      </fieldset>

      {secao(
        "Observações",
        <>
          <fieldset
            disabled={readOnly}
            className="grid grid-cols-2 gap-4 min-w-0"
          >
            <Field label="Ajuste Feito no Arquivo">
              <textarea
                aria-label="Ajuste Feito no Arquivo"
                value={data.ajusteArquivo ?? ""}
                onChange={(e) => set("ajusteArquivo", e.target.value)}
                rows={3}
                className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none resize-none"
                style={inputStyle}
              />
            </Field>
            <Field label="Problemas no Arquivo">
              <textarea
                aria-label="Problemas no Arquivo"
                value={data.problemasArquivo ?? ""}
                onChange={(e) => set("problemasArquivo", e.target.value)}
                rows={3}
                placeholder="O PCP recebe junto com a ficha"
                className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none resize-none"
                style={inputStyle}
              />
            </Field>
          </fieldset>
          {/* igual ao Deskflow: com ajuste/problema escrito, avisa o cliente (WhatsApp/e-mail).
            Fica fora do fieldset pra funcionar também com a ficha em leitura. */}
          {aviso &&
            (data.ajusteArquivo?.trim() || data.problemasArquivo?.trim()) && (
              <div className="mt-3">
                <NotifyClientButtons
                  checklistId={aviso.checklistId}
                  op={aviso.op}
                  client={aviso.client}
                  sections={[
                    {
                      key: "ajusteArquivo",
                      label: "Ajuste Feito no Arquivo",
                      text: data.ajusteArquivo ?? "",
                    },
                    {
                      key: "problemasArquivo",
                      label: "Problemas no Arquivo",
                      text: data.problemasArquivo ?? "",
                    },
                  ]}
                />
              </div>
            )}
        </>,
      )}

      <fieldset disabled={readOnly} className="space-y-4 min-w-0">
        {secao(
          "Assinaturas",
          <div className="grid grid-cols-3 gap-3">
            <Field label="Check-List — Operador">
              <TextInput
                value={data.assinaturaCheckList ?? ""}
                onChange={(v) => set("assinaturaCheckList", v)}
              />
            </Field>
            <Field label="Finalizado Por">
              <TextInput
                value={data.assinaturaFinalizado ?? ""}
                onChange={(v) => set("assinaturaFinalizado", v)}
              />
            </Field>
            <Field label="Conferência">
              <TextInput
                value={data.assinaturaConferencia ?? ""}
                onChange={(v) => set("assinaturaConferencia", v)}
              />
            </Field>
          </div>,
        )}
      </fieldset>
    </div>
  );
}
