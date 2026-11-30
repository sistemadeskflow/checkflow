'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';

/** Abridor instalado uma vez por computador (public/ferramentas): registra o protocolo checkflow: */
export const INSTALADOR_ABRIR_PASTA = '/ferramentas/instalar-abrir-pasta.cmd';

/** `checkflow:abrir?caminho=...` — o navegador não abre \\servidor\pasta direto; o abridor abre no Explorer. */
export const linkAbrirPasta = (caminho: string) => `checkflow:abrir?caminho=${encodeURIComponent(caminho)}`;

/** Neste navegador o "Abrir" já funcionou uma vez: não oferece mais o instalador. */
const CHAVE_ABRIDOR_OK = 'checkflow:abridor-ok';
const ESPERA_MS = 2000;

async function copiarTexto(caminho: string) {
  try {
    await navigator.clipboard.writeText(caminho);
    toast.success('Endereço copiado — cole no Explorer');
  } catch {
    toast.error('Não foi possível copiar');
  }
}

/**
 * Caminho de rede do trabalho com "Abrir" (Explorer, via abridor instalado no computador) e
 * "Copiar". Se o Abrir não fizer nada — o navegador não perde o foco em 2 s, sinal de que o
 * protocolo checkflow: não está instalado — oferece o instalador na hora.
 * São links, não botões: funcionam dentro de formulário em modo leitura (fieldset desabilitado).
 */
export default function EnderecoRede({ caminho, pequeno, ajuda }: { caminho: string; pequeno?: boolean; ajuda?: boolean }) {
  const [instalar, setInstalar] = useState(false);
  if (!caminho) return <span style={{ color: 'var(--text-3)' }}>—</span>;

  function abrir(e: React.MouseEvent) {
    e.stopPropagation();
    let saiu = false;
    const marcar = () => {
      saiu = true;
    };
    window.addEventListener('blur', marcar);
    document.addEventListener('visibilitychange', marcar);
    window.setTimeout(() => {
      window.removeEventListener('blur', marcar);
      document.removeEventListener('visibilitychange', marcar);
      if (saiu) localStorage.setItem(CHAVE_ABRIDOR_OK, '1');
      else if (!localStorage.getItem(CHAVE_ABRIDOR_OK)) setInstalar(true);
    }, ESPERA_MS);
  }

  const botao = 'shrink-0 h-6 px-1.5 rounded inline-flex items-center gap-1 text-[11px]';
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full" data-testid="endereco-rede">
      <i className="ri-folder-shared-line shrink-0" style={{ color: 'var(--accent)' }} />
      <span className={`font-mono truncate ${pequeno ? 'text-[11px]' : 'text-[12px]'}`} style={{ color: 'var(--text-1)' }} title={caminho}>
        {caminho}
      </span>
      <a href={linkAbrirPasta(caminho)} onClick={abrir} title="Abrir a pasta no Explorer" aria-label="Abrir a pasta no Explorer" className={botao} style={{ color: 'var(--accent)', background: 'var(--accent-dim)' }}>
        <i className="ri-folder-open-line" />
        {!pequeno && 'Abrir'}
      </a>
      <a
        href="#"
        role="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void copiarTexto(caminho);
        }}
        title="Copiar endereço"
        aria-label="Copiar endereço"
        className={botao}
        style={{ color: 'var(--text-3)' }}
      >
        <i className="ri-file-copy-line" />
      </a>
      {ajuda && (
        <a
          href="#"
          role="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setInstalar(true);
          }}
          className="shrink-0 text-[10px] underline"
          style={{ color: 'var(--text-3)' }}
        >
          não abriu?
        </a>
      )}
      {instalar && <InstalarAbridor caminho={caminho} onClose={() => setInstalar(false)} />}
    </span>
  );
}

/** Passo a passo para instalar o abridor neste computador (uma vez, sem administrador). */
function InstalarAbridor({ caminho, onClose }: { caminho: string; onClose: () => void }) {
  const passo = (n: number, conteudo: React.ReactNode) => (
    <li className="flex gap-2.5">
      <span className="shrink-0 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
        {n}
      </span>
      <div className="text-[12px] leading-relaxed" style={{ color: 'var(--text-2)' }}>
        {conteudo}
      </div>
    </li>
  );
  // portal: fica por cima de qualquer modal e fora do fieldset desabilitado da ficha
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={onClose}>
      <div role="dialog" aria-label="Instalar o abridor de pastas" onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-lg p-5 space-y-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-1)' }}>
              <i className="ri-folder-open-line" style={{ color: 'var(--accent)' }} /> Abrir pastas no Explorer
            </h2>
            <p className="text-[12px] mt-1" style={{ color: 'var(--text-3)' }}>
              Este computador ainda não tem o abridor do CheckFlow. É instalado <b>uma vez só</b>, sem administrador.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" style={{ color: 'var(--text-3)' }}>
            <i className="ri-close-line text-lg" />
          </button>
        </div>

        <ol className="space-y-2.5">
          {passo(
            1,
            <a
              href={INSTALADOR_ABRIR_PASTA}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-semibold"
              style={{ background: 'var(--accent)', color: '#00131c' }}
            >
              <i className="ri-download-2-line" /> Baixar o instalador
            </a>,
          )}
          {passo(
            2,
            <>
              Abra o arquivo baixado (<b>instalar-abrir-pasta.cmd</b>) com dois cliques. Se aparecer &quot;O Windows protegeu o computador&quot;, clique em{' '}
              <b>Mais informações → Executar assim mesmo</b>. Quando aparecer &quot;Pronto!&quot;, aperte qualquer tecla.
            </>,
          )}
          {passo(
            3,
            <>
              Clique em <b>Abrir</b> de novo. O navegador pergunta se pode abrir o CheckFlow: marque <b>sempre permitir</b> e confirme.
            </>,
          )}
        </ol>

        <p className="text-[11px] p-2 rounded-md" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
          Se o navegador já perguntou &quot;Abrir CheckFlow?&quot; e você confirmou, pode fechar esta mensagem. O abridor só abre pastas; nunca executa
          arquivos.
        </p>

        <div className="flex justify-between gap-2">
          <button type="button" onClick={() => void copiarTexto(caminho)} className="px-3 py-1.5 rounded-md text-[12px]" style={{ color: 'var(--text-2)', border: '1px solid var(--border)' }}>
            <i className="ri-file-copy-line" /> Enquanto isso, copiar o endereço
          </button>
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-md text-[12px]" style={{ color: 'var(--text-2)' }}>
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
