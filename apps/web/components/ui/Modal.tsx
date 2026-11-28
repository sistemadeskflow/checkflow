'use client';

/** Modal no padrão visual do Deskflow (fundo escurecido, cartão bg-1 com borda). */
export default function Modal({
  titulo,
  onClose,
  largura = 'max-w-sm',
  children,
}: {
  titulo: string;
  onClose: () => void;
  largura?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={onClose}>
      <div
        role="dialog"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${largura} rounded-lg p-4 max-h-[90vh] overflow-y-auto`}
        style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            {titulo}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" style={{ color: 'var(--text-3)' }}>
            <i className="ri-close-line text-lg" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
