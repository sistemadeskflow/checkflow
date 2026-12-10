'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, Campo, inputClasse, inputStyle } from '@/components/ui/form';
import { ApiError } from '@/lib/api';
import { useMoverPendencia, useSectors } from '@/lib/hooks';
import type { PendenciaDetalhe } from '@/lib/types';

/** Repassa o card para qualquer setor — o mesmo que arrastar no quadro, sem depender das ações do fluxo. */
export default function TransferirPendencia({
  pendencia,
  checklistId,
  setorPreenchimentoId,
  onClose,
}: {
  pendencia: PendenciaDetalhe;
  checklistId: string;
  setorPreenchimentoId?: string;
  onClose: () => void;
}) {
  const { data: setores } = useSectors();
  const mover = useMoverPendencia();
  const [setorId, setSetorId] = useState('');
  const [comentario, setComentario] = useState('');
  const [avisarCliente, setAvisarCliente] = useState(false);
  const destino = setores?.find((s) => s.id === setorId);

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!destino) return;
    mover.mutate(
      {
        pendencia: { id: pendencia.id, atualizadaEm: pendencia.atualizadaEm, status: pendencia.status, checklistId },
        setor: { id: destino.id, name: destino.name },
        comentario: comentario.trim() || undefined,
        avisarCliente,
      },
      {
        onSuccess: () => {
          toast.success(`Transferida para ${destino.name}`);
          onClose();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Não foi possível transferir'),
      },
    );
  }

  return (
    <Modal titulo="Transferir para outro setor" onClose={onClose} largura="max-w-md">
      <form onSubmit={confirmar} className="space-y-3" data-testid="modal-transferir">
        <Campo rotulo={`De ${pendencia.setorAtual.name} para *`}>
          <select required autoFocus value={setorId} onChange={(e) => setSetorId(e.target.value)} className={inputClasse} style={inputStyle}>
            <option value="">Selecione o setor...</option>
            {setores
              ?.filter((s) => s.id !== pendencia.setorAtual.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </Campo>
        {pendencia.status === 'AGUARDANDO_ARQUIVO' && !!setorId && setorId === setorPreenchimentoId && (
          <p className="text-[12px]" style={{ color: 'var(--c-warn)' }}>
            <i className="ri-information-line" /> Chegou arquivo novo do cliente? Arraste o card no quadro de conferência: ele já abre o registro da REV.
          </p>
        )}
        <Campo rotulo="Comentário (opcional)">
          <textarea
            rows={3}
            maxLength={2000}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            className={inputClasse}
            style={inputStyle}
            placeholder="Explique para o próximo setor"
          />
        </Campo>
        <label className="flex items-start gap-2 text-[12px]" style={{ color: 'var(--text-2)' }}>
          <input type="checkbox" className="mt-0.5" checked={avisarCliente} onChange={(e) => setAvisarCliente(e.target.checked)} />
          <b>Precisa avisar o cliente</b>
        </label>
        <div className="flex gap-2">
          <BotaoSecundario type="button" onClick={onClose} className="flex-1">
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={!destino || mover.isPending} className="flex-1">
            Transferir
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}
