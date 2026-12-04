'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { useImportarPreflight, usePreflight } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import { contar, descrever, GRAVIDADE, textoProblemas, type OcorrenciaPreflight, type PreflightDoArquivo } from '@/lib/preflight';

const FONTE = { PITSTOP: 'PitStop', PREFLIGHT: 'Preflight+' } as const;
const graves = (a: PreflightDoArquivo) => a.ocorrencias.filter((o) => o.gravidade === 'ERRO' || o.gravidade === 'AVISO');

/**
 * Box "Preflight do arquivo": importa da pasta do trabalho os erros e avisos do PitStop
 * (`_relatorio.pdf`) e do Preflight+ do Prinergy e guarda uma cópia na OP — todos os setores
 * veem. No preenchimento, `onCopiarProblemas` leva os erros para "Problemas no arquivo".
 */
export default function PreflightArquivo({ checklistId, onCopiarProblemas }: { checklistId: string; onCopiarProblemas?: (texto: string) => void }) {
  const { data } = usePreflight(checklistId);
  const importar = useImportarPreflight(checklistId);
  const [aberto, setAberto] = useState(true);
  const [comAvisos, setComAvisos] = useState(false);
  const preflight = data?.preflight ?? null;
  const arquivos = preflight?.arquivos ?? [];
  const erros = contar(arquivos, 'ERRO');
  const avisos = contar(arquivos, 'AVISO');
  const comProblema = [...arquivos].filter((a) => graves(a).length).sort((a, b) => contar([b], 'ERRO') - contar([a], 'ERRO'));
  const limpos = arquivos.filter((a) => !graves(a).length);

  function importarDaPasta() {
    importar.mutate(undefined, {
      onSuccess: (r) => {
        const e = contar(r.preflight?.arquivos ?? [], 'ERRO');
        if (!r.preflight?.arquivos.length) toast.info('Nenhum relatório do PitStop ou do Preflight+ na pasta do trabalho');
        else toast.success(e ? `Preflight importado — ${e} erro${e > 1 ? 's' : ''}` : 'Preflight importado — sem erros');
      },
      onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao importar o preflight'),
    });
  }

  function copiar() {
    const texto = textoProblemas(arquivos, comAvisos);
    if (!texto) return toast.info(comAvisos ? 'Nenhum erro ou aviso para copiar' : 'Nenhum erro para copiar');
    onCopiarProblemas?.(texto);
    toast.success('Copiado para "Problemas no arquivo" — revise o texto na ficha');
  }

  return (
    <div className="rounded-lg" style={{ background: 'var(--bg-1)', border: `1px solid ${erros ? 'var(--c-err)' : 'var(--border)'}` }} data-testid="preflight-arquivo">
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 flex-wrap">
        <button type="button" onClick={() => setAberto(!aberto)} className="min-w-0 text-left" disabled={!preflight}>
          <div className="text-[12px] font-semibold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-1)' }}>
            <i className="ri-shield-check-line" style={{ color: 'var(--accent)' }} /> Preflight do arquivo
            {preflight && (
              <>
                <Contador n={erros} g="ERRO" />
                <Contador n={avisos} g="AVISO" />
                {!erros && !avisos && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                    sem erros
                  </span>
                )}
                <i className={aberto ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} style={{ color: 'var(--text-3)' }} />
              </>
            )}
          </div>
          <div className="text-[10px] truncate" style={{ color: 'var(--text-3)' }} title={preflight?.pasta}>
            {preflight
              ? `Importado ${data?.lidoEm ? dataHora(data.lidoEm) : '—'} · ${arquivos.length} arquivo${arquivos.length === 1 ? '' : 's'} (PitStop e Preflight+ do Prinergy)`
              : 'Ainda não importado — lê os relatórios do PitStop e do Preflight+ na pasta do trabalho'}
          </div>
        </button>
        <button
          type="button"
          onClick={importarDaPasta}
          disabled={importar.isPending}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium shrink-0 disabled:opacity-50"
          style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}
        >
          <i className={importar.isPending ? 'ri-loader-4-line animate-spin' : 'ri-download-cloud-2-line'} />
          {importar.isPending ? 'Lendo relatórios…' : preflight ? 'Atualizar' : 'Importar do PitStop / Prinergy'}
        </button>
      </div>

      {preflight && aberto && (
        <div className="px-3 pb-3 space-y-2">
          {comProblema.map((a) => (
            <ArquivoComProblema key={`${a.fonte}:${a.nome}`} arquivo={a} />
          ))}
          {limpos.length > 0 && (
            <details className="text-[11px]" style={{ color: 'var(--text-3)' }}>
              <summary className="cursor-pointer">
                <i className="ri-checkbox-circle-line" style={{ color: 'var(--accent)' }} /> {limpos.length} arquivo{limpos.length > 1 ? 's' : ''} sem erros nem avisos
              </summary>
              <ul className="mt-1 pl-4 list-disc">
                {limpos.map((a) => (
                  <li key={`${a.fonte}:${a.nome}`}>
                    {a.nome} <span className="opacity-70">· {FONTE[a.fonte]}</span>
                    <Detalhes ocorrencias={a.ocorrencias} />
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preflight.erros.length > 0 && (
            <details className="text-[11px]" style={{ color: 'var(--c-warn)' }}>
              <summary className="cursor-pointer">{preflight.erros.length} relatório(s) não lido(s)</summary>
              <ul className="mt-1 pl-4 list-disc">
                {preflight.erros.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </details>
          )}
          {onCopiarProblemas && (erros > 0 || avisos > 0) && (
            <div className="flex items-center gap-3 flex-wrap pt-1">
              <button
                type="button"
                onClick={copiar}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium"
                style={{ background: 'var(--c-err-dim)', color: 'var(--c-err)' }}
              >
                <i className="ri-file-copy-line" /> Copiar para &quot;Problemas no arquivo&quot;
              </button>
              <label className="flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-2)' }}>
                <input type="checkbox" checked={comAvisos} onChange={(e) => setComAvisos(e.target.checked)} /> incluir avisos
              </label>
              <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>
                problema no arquivo segue para o PCP ao concluir — revise o texto antes
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Contador({ n, g }: { n: number; g: 'ERRO' | 'AVISO' }) {
  if (!n) return null;
  const s = GRAVIDADE[g];
  return (
    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: s.fundo, color: s.cor }} data-testid={`preflight-${g.toLowerCase()}s`}>
      {n} {n === 1 ? s.rotulo.toLowerCase() : s.plural}
    </span>
  );
}

function ArquivoComProblema({ arquivo: a }: { arquivo: PreflightDoArquivo }) {
  return (
    <div className="rounded-md p-2" style={{ background: 'var(--bg-2)', border: '1px solid var(--border-subtle)' }} data-preflight-arquivo={a.nome}>
      <div className="text-[11px] font-medium truncate" style={{ color: 'var(--text-1)' }} title={a.nome}>
        {a.nome}
      </div>
      <div className="text-[10px] mb-1" style={{ color: 'var(--text-3)' }}>
        {FONTE[a.fonte]}
        {a.medidoEm ? ` · ${dataHora(a.medidoEm)}` : ''}
      </div>
      <ul className="space-y-0.5">
        {a.ocorrencias
          .filter((o) => o.gravidade === 'ERRO' || o.gravidade === 'AVISO')
          .map((o, i) => (
            <Linha key={i} o={o} />
          ))}
      </ul>
      <Detalhes ocorrencias={a.ocorrencias} />
    </div>
  );
}

function Linha({ o }: { o: OcorrenciaPreflight }) {
  const s = GRAVIDADE[o.gravidade];
  return (
    <li className="flex gap-1.5 text-[11px]" style={{ color: 'var(--text-2)' }}>
      <i className={`${s.icone} shrink-0`} style={{ color: s.cor }} title={s.rotulo} />
      <span>{descrever(o)}</span>
    </li>
  );
}

/** Informações e correções feitas pelo PitStop — recolhidas. */
function Detalhes({ ocorrencias }: { ocorrencias: OcorrenciaPreflight[] }) {
  const resto = ocorrencias.filter((o) => o.gravidade === 'INFO' || o.gravidade === 'CORRECAO');
  if (!resto.length) return null;
  const info = resto.filter((o) => o.gravidade === 'INFO').length;
  const corr = resto.length - info;
  return (
    <details className="mt-1 text-[10px]" style={{ color: 'var(--text-3)' }}>
      <summary className="cursor-pointer">{[info && `${info} informaç${info > 1 ? 'ões' : 'ão'}`, corr && `${corr} correç${corr > 1 ? 'ões' : 'ão'} do PitStop`].filter(Boolean).join(' · ')}</summary>
      <ul className="mt-1 space-y-0.5">
        {resto.map((o, i) => (
          <Linha key={i} o={o} />
        ))}
      </ul>
    </details>
  );
}
