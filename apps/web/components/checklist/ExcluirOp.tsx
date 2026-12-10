'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import { BotaoSecundario } from '@/components/ui/form';
import { ApiError } from '@/lib/api';
import { useExcluirChecklist, useUsoDaOp } from '@/lib/hooks';

/** Excluir a OP mostrando antes quem está com ela; em uso, exige marcar que está ciente. */
export default function ExcluirOp({
  id,
  referencia,
  onClose,
  onExcluida,
}: {
  id: string;
  referencia: string;
  onClose: () => void;
  onExcluida: () => void;
}) {
  const { data: uso, error } = useUsoDaOp(id);
  const excluir = useExcluirChecklist();
  const [ciente, setCiente] = useState(false);

  // mutateAsync: o aviso de "OP excluída" desmonta esta tela antes da resposta — os callbacks
  // do mutate não rodariam e quem excluiu ficaria parado nela
  async function confirmar() {
    try {
      await excluir.mutateAsync({ id, confirmar: !!uso?.emUso && ciente });
      toast.success(`OP ${referencia} excluída`);
      onExcluida();
    } catch (e) {
      // alguém abriu a OP entre a consulta e o clique: a API barra e a lista acima atualiza
      toast.error(e instanceof ApiError ? e.message : 'Erro ao excluir OP');
    }
  }

  return (
    <Modal titulo={`Excluir a OP ${referencia}?`} onClose={onClose} largura="max-w-md">
      <div className="space-y-3 text-[12px]" style={{ color: 'var(--text-2)' }} data-testid="modal-excluir-op">
        <p>Apaga a ficha, as rodadas, pendências, alterações e avisos desta OP. Não dá para desfazer (fica registrado na auditoria).</p>

        {!uso && !error && <p>Verificando quem está com a OP…</p>}
        {error && <p style={{ color: 'var(--c-err)' }}>{error.message}</p>}

        {uso?.emUso && (
          <div className="p-2.5 rounded-md space-y-1.5" style={{ background: 'var(--c-warn-dim)', color: 'var(--text-1)' }} data-testid="op-em-uso">
            <b style={{ color: 'var(--c-warn)' }}>
              <i className="ri-error-warning-line" /> Outras pessoas estão usando esta OP
            </b>
            <ul className="list-disc pl-5">
              {uso.trabalhos.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {uso.pessoas.map((p) => (
                <li key={p.nome + p.setor}>
                  <b>{p.nome}</b>
                  {p.setor && p.setor !== p.nome ? ` (${p.setor})` : ''} está com a tela aberta
                  {p.preenchendo && ' — preenchendo, pode ter coisa não salva'}
                </li>
              ))}
            </ul>
            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={ciente} onChange={(e) => setCiente(e.target.checked)} data-testid="ciente-excluir" />
              Excluir mesmo assim, interrompendo essas pessoas
            </label>
          </div>
        )}
        {!!uso?.setores.length && (
          <p>
            A OP está com: <b style={{ color: 'var(--text-1)' }}>{uso.setores.map((s) => s.name).join(', ')}</b>. Quem é do setor recebe a notificação da exclusão.
          </p>
        )}

        <div className="flex gap-2">
          <BotaoSecundario type="button" onClick={onClose} className="flex-1">
            Cancelar
          </BotaoSecundario>
          <button
            type="button"
            onClick={confirmar}
            disabled={!uso || (uso.emUso && !ciente) || excluir.isPending}
            className="flex-1 px-3 py-2 rounded-md text-[12px] font-semibold disabled:opacity-40"
            style={{ background: 'var(--c-err)', color: '#fff' }}
          >
            Excluir OP
          </button>
        </div>
      </div>
    </Modal>
  );
}
