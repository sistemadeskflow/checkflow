'use client';

import { toast } from 'sonner';

/** Caminho de rede do trabalho com botão de copiar — o navegador não abre \\servidor\pasta
 * direto, então o operador copia e cola no Explorer. */
export default function EnderecoRede({ caminho, pequeno }: { caminho: string; pequeno?: boolean }) {
  if (!caminho) return <span style={{ color: 'var(--text-3)' }}>—</span>;

  async function copiar(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(caminho);
      toast.success('Endereço copiado — cole no Explorer');
    } catch {
      toast.error('Não foi possível copiar');
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
      <i className="ri-folder-shared-line shrink-0" style={{ color: 'var(--accent)' }} />
      <span className={`font-mono truncate ${pequeno ? 'text-[11px]' : 'text-[12px]'}`} style={{ color: 'var(--text-1)' }} title={caminho}>
        {caminho}
      </span>
      <button type="button" onClick={copiar} title="Copiar endereço" aria-label="Copiar endereço" className="shrink-0 w-6 h-6 rounded flex items-center justify-center" style={{ color: 'var(--text-3)' }}>
        <i className="ri-file-copy-line" />
      </button>
    </span>
  );
}
