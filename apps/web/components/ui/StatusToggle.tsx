'use client';

import type { ChecklistStatusValue } from '@/lib/types';

// Igual ao Deskflow: um botão só, que alterna — → OK → Problema → N/A a cada clique.
const STATES: { value: ChecklistStatusValue; texto: string; icon: string; color: string }[] = [
  { value: '', texto: '—', icon: 'ri-circle-line', color: 'var(--text-3)' },
  { value: 'OK', texto: 'OK', icon: 'ri-check-line', color: 'var(--accent)' },
  { value: 'PROBLEMA', texto: 'Problema', icon: 'ri-close-line', color: 'var(--c-err)' },
  { value: 'NA', texto: 'N/A', icon: 'ri-forbid-line', color: 'var(--text-3)' },
];

export default function StatusToggle({
  value,
  onChange,
}: {
  value: ChecklistStatusValue;
  onChange: (v: ChecklistStatusValue) => void;
}) {
  const current = STATES.find((s) => s.value === value) ?? STATES[0];

  function cycle() {
    const idx = STATES.findIndex((s) => s.value === value);
    onChange(STATES[(idx + 1) % STATES.length].value);
  }

  return (
    <button
      type="button"
      onClick={cycle}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium shrink-0"
      style={{
        background: current.value ? `color-mix(in srgb, ${current.color} 15%, transparent)` : 'var(--bg-2)',
        color: current.color,
        border: `1px solid ${current.value ? `color-mix(in srgb, ${current.color} 35%, transparent)` : 'var(--border)'}`,
      }}
    >
      <i className={current.icon} />
      {current.texto}
    </button>
  );
}
