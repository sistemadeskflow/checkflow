'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAdicionarImagem, useImagens, useRemoverImagem } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import type { ImagemChecklist } from '@/lib/types';
import { inputPequeno, inputStyle } from '@/components/ui/form';

const TAMANHO_MAXIMO = 8 * 1024 * 1024;

function lerComoDataUrl(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result as string);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

const urlDa = (checklistId: string, imagemId: string) => `${apiUrl()}/checklists/${checklistId}/imagens/${imagemId}`;

/**
 * Prints da OP (ex.: a tela do verniz localizado ou do hot stamping): clica na área e cola com
 * Ctrl+V, arrasta o arquivo ou escolhe do computador. Todos os setores veem; qualquer um anexa.
 */
export default function ImagensChecklist({ checklistId, elementos = [], alteracaoId }: { checklistId: string; elementos?: string[]; alteracaoId?: string }) {
  const { user } = useAuth();
  const { data: imagens = [] } = useImagens(checklistId, alteracaoId);
  const adicionar = useAdicionarImagem(checklistId);
  const remover = useRemoverImagem(checklistId);
  const [elemento, setElemento] = useState('');
  const [legenda, setLegenda] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const [ampliada, setAmpliada] = useState<ImagemChecklist | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const nomes = [...new Set(elementos.map((e) => e.trim()).filter(Boolean))];
  const gestao = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  async function enviar(arquivos: File[]) {
    const imagensArq = arquivos.filter((a) => a.type.startsWith('image/'));
    if (!imagensArq.length) {
      toast.error('Nada para colar — copie um print (Win+Shift+S) e cole aqui');
      return;
    }
    for (const arquivo of imagensArq) {
      if (arquivo.size > TAMANHO_MAXIMO) {
        toast.error(`${arquivo.name || 'Imagem'} passa de 8 MB`);
        continue;
      }
      try {
        await adicionar.mutateAsync({ base64: await lerComoDataUrl(arquivo), legenda: legenda.trim() || undefined, elemento: elemento || undefined, alteracaoId });
        toast.success('Print anexado à OP');
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Erro ao anexar imagem');
      }
    }
    setLegenda('');
  }

  function aoColar(e: React.ClipboardEvent) {
    const arquivos = [...e.clipboardData.files];
    if (!arquivos.length) return;
    e.preventDefault();
    void enviar(arquivos);
  }

  function excluir(img: ImagemChecklist) {
    if (!confirm('Remover este print da OP?')) return;
    remover.mutate(img.id, { onSuccess: () => toast.success('Print removido'), onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao remover') });
  }

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }} data-testid="imagens-op">
      <h3 className="text-[11px] font-bold uppercase tracking-widest mb-3" style={{ color: 'var(--accent)' }}>
        <i className="ri-image-line" /> Prints / imagens {imagens.length > 0 && <span style={{ color: 'var(--text-3)' }}>({imagens.length})</span>}
      </h3>

      <div className="flex gap-2 flex-wrap mb-2">
        <select aria-label="Elemento do print" value={elemento} onChange={(e) => setElemento(e.target.value)} className={inputPequeno} style={inputStyle}>
          <option value="">Geral da OP</option>
          {nomes.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <input
          aria-label="Legenda do print"
          placeholder="Legenda (ex.: Verniz localizado, Hot dourado)"
          value={legenda}
          maxLength={200}
          onChange={(e) => setLegenda(e.target.value)}
          // dentro do formulário do checklist, Enter aqui não pode concluir o checklist
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          onPaste={aoColar}
          className={`${inputPequeno} flex-1 min-w-[200px]`}
          style={inputStyle}
        />
      </div>

      <div
        tabIndex={0}
        role="button"
        aria-label="Colar print"
        onPaste={aoColar}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          void enviar([...e.dataTransfer.files]);
        }}
        className="rounded-md p-4 text-center text-[12px] outline-none focus:ring-2 cursor-text"
        style={{
          border: `1px dashed ${arrastando ? 'var(--accent)' : 'var(--border)'}`,
          background: arrastando ? 'var(--accent-dim)' : 'var(--bg-2)',
          color: 'var(--text-3)',
          ['--tw-ring-color' as string]: 'var(--accent)',
        }}
      >
        {adicionar.isPending ? (
          <span>
            <i className="ri-loader-4-line animate-spin" /> Enviando…
          </span>
        ) : (
          <>
            <i className="ri-clipboard-line" /> Clique aqui e cole o print com <b style={{ color: 'var(--text-2)' }}>Ctrl+V</b> — ou arraste a imagem ·{' '}
            <button type="button" onClick={() => seletor.current?.click()} className="underline" style={{ color: 'var(--accent)' }}>
              escolher arquivo
            </button>
          </>
        )}
        <input
          ref={seletor}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            void enviar([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>

      {imagens.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-3">
          {imagens.map((img) => (
            <figure key={img.id} className="rounded-md overflow-hidden" style={{ border: '1px solid var(--border)', background: 'var(--bg-2)' }} data-imagem={img.legenda || img.id}>
              <button type="button" onClick={() => setAmpliada(img)} className="block w-full" aria-label={`Ampliar ${img.legenda || 'print'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- imagem autenticada servida pela API */}
                <img src={urlDa(checklistId, img.id)} alt={img.legenda || 'Print da OP'} className="w-full h-32 object-contain" style={{ background: '#fff' }} />
              </button>
              <figcaption className="px-2 py-1.5 text-[11px] flex items-start justify-between gap-1">
                <div className="min-w-0">
                  <div className="truncate" style={{ color: 'var(--text-1)' }}>
                    {img.alteracao && !alteracaoId && <b style={{ color: 'var(--c-warn)' }}>REV{img.alteracao.numero} · </b>}
                    {img.elemento && <b>{img.elemento} · </b>}
                    {img.legenda || <span style={{ color: 'var(--text-3)' }}>sem legenda</span>}
                  </div>
                  <div className="truncate" style={{ color: 'var(--text-3)' }}>
                    {img.enviadaPor.name} · {dataHora(img.criadaEm)}
                  </div>
                </div>
                {(img.enviadaPor.id === user?.id || gestao) && (
                  <button type="button" onClick={() => excluir(img)} aria-label={`Remover ${img.legenda || 'print'}`} style={{ color: 'var(--c-err)' }}>
                    <i className="ri-delete-bin-line" />
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {ampliada && <Ampliada checklistId={checklistId} imagem={ampliada} onClose={() => setAmpliada(null)} />}
    </div>
  );
}

function Ampliada({ checklistId, imagem, onClose }: { checklistId: string; imagem: ImagemChecklist; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center p-6 gap-2"
      style={{ background: 'rgba(0,0,0,0.85)' }}
      onClick={(e) => {
        // dentro do modal do checklist: o clique não pode fechar o preenchimento
        e.stopPropagation();
        onClose();
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem autenticada servida pela API */}
      <img src={urlDa(checklistId, imagem.id)} alt={imagem.legenda || 'Print da OP'} className="max-w-full max-h-[85vh] object-contain rounded" style={{ background: '#fff' }} />
      <div className="text-[12px] text-white">
        {imagem.elemento && <b>{imagem.elemento} · </b>}
        {imagem.legenda} <span className="opacity-60">— {imagem.enviadaPor.name}, {dataHora(imagem.criadaEm)} · clique ou Esc para fechar</span>
      </div>
    </div>
  );
}
