'use client';

import type { Rotulo } from '@/lib/rotulos';

/** Estilos e peças de formulário no padrão do Deskflow — usados em todas as telas. */
export const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' } as const;
export const inputClasse = 'w-full px-3 py-2 rounded-md text-[13px] outline-none';
export const inputPequeno = 'px-2 py-1.5 rounded-md text-[12px] outline-none';
export const cartaoStyle = { background: 'var(--bg-1)', border: '1px solid var(--border)' } as const;

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
        {rotulo}
      </span>
      {children}
      {dica && (
        <span className="block text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
          {dica}
        </span>
      )}
    </label>
  );
}

export function BotaoPrimario({ className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`py-2 px-3 rounded-md text-[13px] font-medium disabled:opacity-50 ${className}`}
      style={{ background: 'var(--accent)', color: '#00131c', ...props.style }}
    />
  );
}

export function BotaoSecundario({ className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`py-2 px-3 rounded-md text-[13px] disabled:opacity-50 ${className}`}
      style={{ background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)', ...props.style }}
    />
  );
}

export function Selo({ rotulo, pequeno }: { rotulo: Rotulo; pequeno?: boolean }) {
  return (
    <span
      className={`${pequeno ? 'text-[10px] px-1.5' : 'text-[11px] px-2'} py-0.5 rounded-full inline-flex items-center gap-1 whitespace-nowrap`}
      style={{ background: `color-mix(in srgb, ${rotulo.cor} 15%, transparent)`, color: rotulo.cor }}
    >
      <i className={rotulo.icone} />
      {rotulo.texto}
    </span>
  );
}

export function Vazio({ icone, texto }: { icone: string; texto: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-2 rounded-lg" style={{ ...cartaoStyle, color: 'var(--text-3)' }}>
      <i className={`${icone} text-2xl`} />
      <span className="text-[13px]">{texto}</span>
    </div>
  );
}
