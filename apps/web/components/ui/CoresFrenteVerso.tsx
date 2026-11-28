'use client';

import MasterDataMultiSelect from '@/components/ui/MasterDataMultiSelect';

/** Cores de um elemento separadas por frente/verso — mostra o "NxM" (ex.: 4x4, 4x2) pela
 * quantidade de cores escolhida em cada lado (igual ao Deskflow). */
export default function CoresFrenteVerso({
  label,
  frente,
  verso,
  onChangeFrente,
  onChangeVerso,
  disabled,
}: {
  label: string;
  frente: string[];
  verso: string[];
  onChangeFrente: (v: string[]) => void;
  onChangeVerso: (v: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <label className="text-[11px]" style={{ color: 'var(--text-3)' }}>
          {label}
        </label>
        {(frente.length > 0 || verso.length > 0) && (
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
            {frente.length}x{verso.length}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <MasterDataMultiSelect category="COR" label="Frente" values={frente} onChange={onChangeFrente} disabled={disabled} />
        <MasterDataMultiSelect category="COR" label="Verso" values={verso} onChange={onChangeVerso} disabled={disabled} />
      </div>
    </div>
  );
}
