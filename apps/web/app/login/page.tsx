'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth, ApiError } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { api } from '@/lib/api';
import { ROLES } from '@/lib/rotulos';
import Logo from '@/components/Logo';
import type { Operator } from '@/lib/types';

function avatarGradient(role: string) {
  return role === 'ADMIN'
    ? 'linear-gradient(135deg, #F59E0B, #D97706)'
    : role === 'GESTOR'
      ? 'linear-gradient(135deg, #22C55E, #16A34A)'
      : 'linear-gradient(135deg, #38BDF8, #0EA5E9)';
}

function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

function subtitulo(op: Operator) {
  return op.jobTitle ?? op.sector?.name ?? ROLES[op.role];
}

export default function LoginPage() {
  const { login, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const [selected, setSelected] = useState<Operator | null>(null);
  const [ping, setPing] = useState<number | null>(null);

  const { data: operators, isLoading } = useQuery({
    queryKey: ['auth', 'operators'],
    queryFn: () => api.get<Operator[]>('/auth/operators'),
  });

  useEffect(() => {
    if (user) router.replace('/fila');
  }, [user, router]);

  useEffect(() => {
    const start = performance.now();
    api
      .get('/health')
      .then(() => setPing(Math.round(performance.now() - start)))
      .catch(() => setPing(null));
  }, []);

  return (
    <div className="flex h-screen relative" style={{ background: 'var(--bg-0)' }}>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(70% 50% at 12% -8%, rgba(14,165,233,0.18), rgba(0,0,0,0) 65%), radial-gradient(60% 45% at 92% 105%, rgba(56,189,248,0.16), rgba(0,0,0,0) 60%), radial-gradient(38% 28%, rgba(14,165,233,0.06), rgba(0,0,0,0) 65%)',
        }}
      />
      <div className="absolute top-5 right-5 z-10">
        <button
          type="button"
          onClick={toggleTheme}
          className="relative w-9 h-9 rounded-full flex items-center justify-center"
          style={{ background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
        >
          <i className={theme === 'dark' ? 'ri-sun-line' : 'ri-moon-line'} />
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center text-center relative overflow-hidden" style={{ padding: '96px 80px 96px 64px' }}>
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: 'radial-gradient(circle, rgba(14,165,233,0.2) 1px, transparent 1.4px)',
            backgroundSize: '28px 28px',
            opacity: 0.55,
          }}
        />
        <div className="relative flex flex-col items-center">
          <Logo tamanho="grande" />
          <div
            className="text-[10px] font-bold uppercase"
            style={{ marginTop: 44, color: 'var(--text-3)', fontFamily: 'var(--font-geist-mono)', letterSpacing: '2.2px' }}
          >
            Checklist · Pendências · Setores
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-center" style={{ color: 'var(--text-2)', maxWidth: 460 }}>
            Confira cada trabalho com checklists dinâmicos e resolva divergências entre pré-impressão, PCP e comercial
            sem perder o histórico de quem decidiu o quê.
          </p>
          <div
            className="mt-6 flex items-center gap-2 px-3 py-1.5 rounded-full text-[10px] font-bold tracking-widest uppercase"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-3)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: ping !== null ? '#22c55e' : 'var(--c-err)' }} />
            {ping !== null ? `Servidor online · ${ping} ms` : 'Servidor offline'}
          </div>
        </div>
      </div>

      <div className="relative w-px shrink-0" style={{ background: 'var(--border)' }}>
        <span
          className="absolute top-1/2 left-1/2 font-bold uppercase whitespace-nowrap"
          style={{
            color: 'var(--text-3)',
            fontFamily: 'var(--font-geist-mono)',
            fontSize: 9,
            letterSpacing: '2.52px',
            writingMode: 'vertical-rl',
            transform: 'translate(-50%, -50%)',
          }}
        >
          CheckFlow · 2026
        </span>
      </div>

      <div className="flex-1 flex flex-col justify-center overflow-y-auto relative" style={{ padding: '96px 64px 96px 80px' }}>
        <div style={{ maxWidth: 480 }}>
          <div className="mb-1">
            <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-3)', fontFamily: 'var(--font-geist-mono)', letterSpacing: '2.5px' }}>
              Usuários
            </span>
          </div>
          <p className="text-[12px]" style={{ color: 'var(--text-3)', marginBottom: 22 }}>
            Escolha seu perfil para entrar
          </p>

          {isLoading && (
            <p className="text-[12px]" style={{ color: 'var(--text-3)' }}>
              Carregando…
            </p>
          )}

          <div className="flex flex-col" style={{ gap: 9 }}>
            {operators?.map((op, index) => (
              <button
                key={op.id}
                onClick={() => setSelected(op)}
                className="w-full flex items-center transition-colors"
                style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', borderRadius: 14, padding: '13px 18px 13px 14px', gap: 14 }}
              >
                <span className="shrink-0" style={{ width: 32, fontSize: 10, fontWeight: 700, letterSpacing: '1.6px', color: 'var(--text-3)' }}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span
                  className="flex items-center justify-center font-bold shrink-0"
                  style={{ width: 38, height: 38, fontSize: 11, borderRadius: 12, background: avatarGradient(op.role), color: '#fff' }}
                >
                  {initials(op.name)}
                </span>
                <span className="flex-1 min-w-0 flex flex-col text-left" style={{ gap: 2 }}>
                  <span className="block truncate" style={{ fontSize: 14, fontWeight: 700, letterSpacing: '-0.14px', color: 'var(--text-1)' }}>
                    {op.name}
                  </span>
                  <span className="block text-[10px] uppercase tracking-wide" style={{ color: 'var(--text-3)' }}>
                    {subtitulo(op)}
                  </span>
                </span>
                <i className="ri-arrow-right-line" style={{ color: 'var(--text-3)', fontSize: 17 }} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {selected && (
        <PasswordModal
          operator={selected}
          onCancel={() => setSelected(null)}
          onSubmit={async (password) => {
            try {
              await login({ userId: selected.id }, password);
              router.replace('/fila');
            } catch (err) {
              toast.error(err instanceof ApiError ? err.message : 'Não foi possível entrar');
            }
          }}
        />
      )}
    </div>
  );
}

function PasswordModal({
  operator,
  onCancel,
  onSubmit,
}: {
  operator: Operator;
  onCancel: () => void;
  onSubmit: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    await onSubmit(password);
    setSubmitting(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={onCancel}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-lg p-5"
        style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-3 mb-5">
          <span
            className="w-11 h-11 rounded-lg flex items-center justify-center text-[13px] font-bold shrink-0"
            style={{ background: avatarGradient(operator.role), color: '#fff' }}
          >
            {initials(operator.name)}
          </span>
          <div>
            <div className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'var(--text-3)' }}>
              Identificação
            </div>
            <div className="text-[15px] font-semibold" style={{ color: 'var(--text-1)' }}>
              {operator.name}
            </div>
            <div className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--text-3)' }}>
              {subtitulo(operator)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between mb-1">
          <label className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'var(--text-3)' }}>
            Senha
          </label>
          <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color: 'var(--c-warn)' }}>
            Obrigatório
          </span>
        </div>
        <div className="relative mb-5">
          <input
            autoFocus
            type={visible ? 'text' : 'password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2.5 pr-9 rounded-md text-[13px] outline-none"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--accent)', color: 'var(--text-1)' }}
          />
          <button type="button" onClick={() => setVisible((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-3)' }}>
            <i className={visible ? 'ri-eye-off-line' : 'ri-eye-line'} />
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2 rounded-md text-[13px] font-medium"
            style={{ background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 py-2 rounded-md text-[13px] font-semibold flex items-center justify-center gap-1.5"
            style={{ background: 'var(--accent)', color: '#00131c' }}
          >
            Entrar <i className="ri-arrow-right-line" />
          </button>
        </div>
      </form>
    </div>
  );
}
