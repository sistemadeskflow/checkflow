"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { api, apiUrl, ApiError } from "@/lib/api";
import { usePermissaoSetor } from "@/lib/hooks";

const inputStyle = {
  background: "var(--bg-2)",
  border: "1px solid var(--border)",
  color: "var(--text-1)",
};

type Envio = { nome: string; bytes: number };

const tamanho = (b: number) =>
  b >= 1024 ** 3
    ? `${(b / 1024 ** 3).toFixed(1)} GB`
    : b >= 1024 ** 2
      ? `${(b / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(1, Math.round(b / 1024))} KB`;

/** Envia com XMLHttpRequest — o fetch não informa o progresso do upload. */
function enviarComProgresso(
  url: string,
  arquivos: File[],
  onProgresso: (fracao: number) => void,
) {
  return new Promise<{ pasta: string; arquivos: Envio[] }>((resolve, reject) => {
    const corpo = new FormData();
    for (const a of arquivos) corpo.append("arquivos", a, a.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgresso(e.loaded / e.total);
    xhr.onload = () => {
      const corpoResposta = (() => {
        try {
          return JSON.parse(xhr.responseText);
        } catch {
          return null;
        }
      })();
      if (xhr.status >= 200 && xhr.status < 300) resolve(corpoResposta);
      else reject(new ApiError(corpoResposta?.message ?? "Erro ao enviar os arquivos", xhr.status));
    };
    xhr.onerror = () => reject(new ApiError("Sem conexão com o servidor durante o envio", 0));
    xhr.send(corpo);
  });
}

/**
 * Pasta da revisão no servidor: cria a pasta com o nome escolhido (REV1, "alteracao 07-12-26")
 * dentro da pasta das alterações da OP, põe o caminho no campo e recebe os arquivos do operador.
 * Só disco — nada fica guardado no sistema.
 */
export default function PastaDaRevisao({
  checklistId,
  sugestao,
  pastaAtual,
  onPasta,
}: {
  checklistId: string;
  /** nome padrão: REV da próxima revisão */
  sugestao: string;
  /** o que está no campo "Pasta dos arquivos" agora */
  pastaAtual: string;
  onPasta: (caminho: string) => void;
}) {
  const podeMexer = usePermissaoSetor("gerenciaArquivos");
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const [criada, setCriada] = useState<{ nome: string; pasta: string } | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const [enviados, setEnviados] = useState<Envio[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const seletor = useRef<HTMLInputElement>(null);

  function alternar(nomeArquivo: string) {
    setConfirmando(false);
    setSelecionados((s) => {
      const novo = new Set(s);
      if (novo.has(nomeArquivo)) novo.delete(nomeArquivo);
      else novo.add(nomeArquivo);
      return novo;
    });
  }

  /** Só oferece o que foi enviado nesta tela — o servidor não guarda quem mandou o quê. */
  async function apagar() {
    if (!criada || !selecionados.size) return;
    setApagando(true);
    try {
      const r = await api.post<{ apagados: string[]; naoEncontrados: string[] }>(
        `/checklists/${checklistId}/alteracoes/arquivos/apagar`,
        { nome: criada.nome, arquivos: [...selecionados] },
      );
      const fora = new Set([...r.apagados, ...r.naoEncontrados]);
      setEnviados((e) => e.filter((a) => !fora.has(a.nome)));
      setSelecionados(new Set());
      setConfirmando(false);
      toast.success(
        `${r.apagados.length} arquivo${r.apagados.length === 1 ? "" : "s"} apagado${r.apagados.length === 1 ? "" : "s"} da pasta ${criada.nome}` +
          (r.naoEncontrados.length ? ` — ${r.naoEncontrados.length} já não estava${r.naoEncontrados.length > 1 ? "m" : ""} lá` : ""),
      );
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Não foi possível apagar");
    } finally {
      setApagando(false);
    }
  }

  // o envio vai para a pasta criada aqui; se o campo foi trocado à mão, não sabemos para onde
  const podeEnviar = !!criada && criada.pasta === pastaAtual;
  const enviando = progresso !== null;

  async function criar() {
    const escolhido = nome.trim() || sugestao;
    setCriando(true);
    try {
      const r = await api.post<{ pasta: string; jaExistia: boolean }>(
        `/checklists/${checklistId}/alteracoes/pasta`,
        { nome: escolhido },
      );
      setCriada({ nome: escolhido, pasta: r.pasta });
      setEnviados([]);
      setSelecionados(new Set());
      setConfirmando(false);
      onPasta(r.pasta);
      toast.success(r.jaExistia ? `A pasta ${escolhido} já existia — caminho atualizado` : `Pasta ${escolhido} criada`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Não foi possível criar a pasta");
    } finally {
      setCriando(false);
    }
  }

  async function enviar(lista: FileList | File[] | null) {
    const arquivos = [...(lista ?? [])];
    if (!arquivos.length || !criada) return;
    setProgresso(0);
    try {
      const r = await enviarComProgresso(
        `${apiUrl()}/checklists/${checklistId}/alteracoes/arquivos?nome=${encodeURIComponent(criada.nome)}`,
        arquivos,
        setProgresso,
      );
      setEnviados((e) => [...e, ...r.arquivos]);
      const renomeados = r.arquivos.filter((a, i) => a.nome !== arquivos[i]?.name);
      toast.success(
        `${r.arquivos.length} arquivo${r.arquivos.length > 1 ? "s" : ""} na pasta ${criada.nome}` +
          (renomeados.length ? ` — ${renomeados.length} com nome repetido ganhou (2), (3)…` : ""),
      );
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Erro ao enviar os arquivos");
    } finally {
      setProgresso(null);
      if (seletor.current) seletor.current.value = "";
    }
  }

  if (!podeMexer) return null;

  return (
    <div className="mt-2 space-y-2" data-testid="pasta-revisao">
      <div className="flex gap-2 items-center">
        <input
          aria-label="Nome da nova pasta"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              criar();
            }
          }}
          placeholder={`Nome da nova pasta — ex.: ${sugestao} ou alteracao ${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}`}
          maxLength={80}
          className="flex-1 px-3 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={criar}
          disabled={criando}
          className="px-3 py-1.5 rounded-md text-[12px] font-medium shrink-0 disabled:opacity-50"
          style={{ background: "var(--accent-dim)", color: "var(--accent)" }}
        >
          <i className={criando ? "ri-loader-4-line animate-spin" : "ri-folder-add-line"} /> Criar pasta
        </button>
      </div>

      {criada && (
        <div
          onDragOver={(e) => {
            if (!podeEnviar || enviando) return;
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => {
            e.preventDefault();
            setArrastando(false);
            if (podeEnviar && !enviando) enviar(e.dataTransfer.files);
          }}
          className="rounded-md p-3 text-[12px]"
          style={{
            border: `1px dashed ${arrastando ? "var(--accent)" : "var(--border)"}`,
            background: arrastando ? "var(--accent-dim)" : "var(--bg-2)",
            color: "var(--text-2)",
          }}
          data-testid="upload-revisao"
        >
          {!podeEnviar ? (
            <span style={{ color: "var(--c-warn)" }}>
              <i className="ri-information-line" /> O caminho foi trocado à mão — o envio vai só para a pasta criada aqui. Crie a pasta de novo para enviar.
            </span>
          ) : enviando ? (
            <div>
              <div className="flex justify-between mb-1">
                <span>
                  <i className="ri-upload-cloud-2-line" /> Enviando para {criada.nome}…
                </span>
                <span className="tabular-nums">{Math.round((progresso ?? 0) * 100)}%</span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border)" }}>
                <div className="h-full" style={{ width: `${(progresso ?? 0) * 100}%`, background: "var(--accent)" }} />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>
                <i className="ri-upload-cloud-2-line" /> Arraste os arquivos aqui para enviar à pasta <b>{criada.nome}</b>
              </span>
              <button
                type="button"
                onClick={() => seletor.current?.click()}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium"
                style={{ background: "var(--accent)", color: "#00131c" }}
              >
                Escolher arquivos
              </button>
            </div>
          )}
          <input ref={seletor} type="file" multiple hidden onChange={(e) => enviar(e.target.files)} aria-label="Escolher arquivos para enviar à pasta" />
          {enviados.length > 0 && (
            <div className="mt-2 text-[11px]" data-testid="enviados-revisao">
              <label className="flex items-center gap-1.5 mb-1" style={{ color: "var(--text-3)" }}>
                <input
                  type="checkbox"
                  checked={selecionados.size === enviados.length}
                  ref={(el) => {
                    if (el) el.indeterminate = selecionados.size > 0 && selecionados.size < enviados.length;
                  }}
                  onChange={(e) => {
                    setConfirmando(false);
                    setSelecionados(e.target.checked ? new Set(enviados.map((a) => a.nome)) : new Set());
                  }}
                  aria-label="Selecionar todos os arquivos enviados"
                />
                {enviados.length} arquivo{enviados.length > 1 ? "s" : ""} enviado{enviados.length > 1 ? "s" : ""} — marque os que foram por engano
              </label>
              <ul className="space-y-0.5">
                {enviados.map((a) => (
                  <li key={a.nome}>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selecionados.has(a.nome)}
                        onChange={() => alternar(a.nome)}
                        aria-label={`Selecionar ${a.nome}`}
                      />
                      <i className="ri-file-line" style={{ color: "var(--accent)" }} />
                      <span style={{ color: "var(--text-1)" }}>{a.nome}</span>
                      <span style={{ color: "var(--text-3)" }}>· {tamanho(a.bytes)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {selecionados.size > 0 && (
                <div className="mt-2 flex items-center gap-2 flex-wrap">
                  {confirmando ? (
                    <>
                      <span style={{ color: "var(--c-err)" }}>
                        Apagar {selecionados.size} arquivo{selecionados.size > 1 ? "s" : ""} da pasta {criada.nome}? Não tem como desfazer.
                      </span>
                      <button
                        type="button"
                        onClick={apagar}
                        disabled={apagando}
                        className="px-2.5 py-1 rounded-md font-medium disabled:opacity-50"
                        style={{ background: "var(--c-err)", color: "#fff" }}
                      >
                        {apagando ? "Apagando…" : "Sim, apagar"}
                      </button>
                      <button type="button" onClick={() => setConfirmando(false)} className="px-2 py-1 rounded-md" style={{ color: "var(--text-2)", border: "1px solid var(--border)" }}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmando(true)}
                      disabled={enviando}
                      className="px-2.5 py-1 rounded-md font-medium disabled:opacity-50"
                      style={{ background: "var(--c-err-dim)", color: "var(--c-err)" }}
                    >
                      <i className="ri-delete-bin-line" /> Apagar selecionado{selecionados.size > 1 ? "s" : ""} ({selecionados.size})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
