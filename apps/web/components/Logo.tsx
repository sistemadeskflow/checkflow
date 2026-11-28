/** Marca do sistema (texto + ícone, no lugar das imagens de logo do Deskflow). */
export default function Logo({ tamanho = 'normal' }: { tamanho?: 'normal' | 'grande' }) {
  const grande = tamanho === 'grande';
  return (
    <span className="flex items-center gap-2 select-none" style={{ color: 'var(--text-1)' }}>
      <span
        className="flex items-center justify-center rounded-lg shrink-0"
        style={{
          width: grande ? 64 : 30,
          height: grande ? 64 : 30,
          background: 'linear-gradient(135deg, #38BDF8, #0EA5E9)',
          color: '#fff',
          fontSize: grande ? 34 : 17,
        }}
      >
        <i className="ri-list-check-3" />
      </span>
      <span className="font-pacifico" style={{ fontSize: grande ? 44 : 20, lineHeight: 1 }}>
        CheckFlow
      </span>
    </span>
  );
}
