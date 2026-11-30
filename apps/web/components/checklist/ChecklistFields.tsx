'use client';

import StatusToggle from '@/components/ui/StatusToggle';
import type { ChecklistStatusValue, ModeloItem } from '@/lib/types';

export function isConferido(value: string) {
  return value === 'true' || value === 'OK' || value === 'PROBLEMA' || value === 'NA';
}

const STATUS_BADGE: Record<string, { icon: string; color: string; texto: string }> = {
  OK: { icon: 'ri-check-line', color: 'var(--accent)', texto: 'OK' },
  PROBLEMA: { icon: 'ri-close-line', color: 'var(--c-err)', texto: 'Problema' },
  NA: { icon: 'ri-forbid-line', color: 'var(--text-3)', texto: 'N/A' },
};

/** Formulário do checklist — mesmo layout e forma de preenchimento do Deskflow: itens
 * agrupados por seção (com contador "n/total conferidos"), Sim/Não como checkbox, Texto
 * como campo livre e OK/Problema/N-A como botão que alterna. `orcados` mostra, ao lado do
 * item, o valor orçado quando houver (histórico; virá do JDF). */
export default function ChecklistFields({
  items,
  values,
  setValue,
  readOnly = false,
  orcados,
}: {
  items: ModeloItem[];
  values: Record<string, string>;
  setValue: (itemId: string, value: string) => void;
  readOnly?: boolean;
  orcados?: Record<string, string | null>;
}) {
  const sectionOrder: string[] = [];
  const bySection = new Map<string, ModeloItem[]>();
  for (const item of items) {
    const key = item.secao ?? '';
    if (!bySection.has(key)) {
      bySection.set(key, []);
      sectionOrder.push(key);
    }
    bySection.get(key)!.push(item);
  }

  return (
    <div className="space-y-4">
      {sectionOrder.map((sectionKey) => {
        const sectionItems = bySection.get(sectionKey)!;
        const icon = sectionItems[0]?.icone;
        const conferidos = sectionItems.filter((i) => isConferido(values[i.id] ?? '')).length;
        return (
          <div key={sectionKey || '__none__'} className="rounded-md overflow-hidden" style={{ border: '1px solid var(--border)' }}>
            {sectionKey && (
              <div className="flex items-center justify-between px-3 py-2" style={{ background: 'var(--bg-2)', borderBottom: '1px solid var(--border)' }}>
                <span className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--text-1)' }}>
                  {icon && <i className={icon} style={{ color: 'var(--accent)' }} />}
                  {sectionKey}
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                  {conferidos}/{sectionItems.length} conferidos
                </span>
              </div>
            )}
            <div>
              {sectionItems.map((item, idx) => {
                const value = values[item.id] ?? '';
                const badge = STATUS_BADGE[value];
                const orcado = orcados?.[item.id];
                return (
                  <div
                    key={item.id}
                    data-item={item.rotulo}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                    style={{ borderTop: idx > 0 ? '1px solid var(--border)' : undefined }}
                  >
                    {item.tipo === 'TEXT' ? (
                      <>
                        <span className="text-[12px] shrink-0 max-w-[45%]" style={{ color: 'var(--text-2)' }}>
                          {item.rotulo}
                          {orcado && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
                              orçado: {orcado}
                            </span>
                          )}
                        </span>
                        {readOnly ? (
                          <span className="text-[12px] flex-1 text-right whitespace-pre-wrap" style={{ color: 'var(--text-1)' }}>
                            {value || '—'}
                          </span>
                        ) : /observa/i.test(item.rotulo) ? (
                          // observação: texto livre, várias linhas, ocupa o resto da linha
                          <textarea
                            aria-label={item.rotulo}
                            value={value}
                            onChange={(e) => setValue(item.id, e.target.value)}
                            rows={3}
                            className="flex-1 min-w-0 px-2 py-1.5 rounded-md text-[12px] outline-none resize-y"
                            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
                          />
                        ) : (
                          <input
                            aria-label={item.rotulo}
                            value={value}
                            onChange={(e) => setValue(item.id, e.target.value)}
                            className="flex-1 min-w-0 max-w-md ml-auto px-2 py-1.5 rounded-md text-[12px] outline-none"
                            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
                          />
                        )}
                      </>
                    ) : item.tipo === 'STATUS' ? (
                      <>
                        <span className="text-[12px] font-medium" style={{ color: 'var(--text-2)' }}>
                          {item.rotulo}
                        </span>
                        {readOnly ? (
                          <span
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium"
                            style={{
                              background: badge ? `color-mix(in srgb, ${badge.color} 15%, transparent)` : 'var(--bg-2)',
                              color: badge?.color ?? 'var(--text-3)',
                            }}
                          >
                            {badge && <i className={badge.icon} />}
                            {badge ? badge.texto : '—'}
                          </span>
                        ) : (
                          <StatusToggle value={value as ChecklistStatusValue} onChange={(v) => setValue(item.id, v)} />
                        )}
                      </>
                    ) : (
                      <label className="flex items-center gap-2 text-[12px] w-full" style={{ color: 'var(--text-2)' }}>
                        <input type="checkbox" disabled={readOnly} checked={value === 'true'} onChange={(e) => setValue(item.id, String(e.target.checked))} />
                        {item.rotulo}
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
