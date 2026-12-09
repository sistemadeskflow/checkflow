'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, inputClasse, inputStyle } from '@/components/ui/form';
import { useDestinosSeparar, useSepararPendencia } from '@/lib/hooks';

/**
 * Separa a pendência que junta arquivo e estrutura: o arquivo vai para quem fala com o cliente,
 * a estrutura (páginas, formato… × orçamento) para PCP/Comercial. Os setores possíveis são o
 * atual e os destinos dos fluxos dele (Configurações › Fluxo).
 */
export default function SepararPendencia({
  pendencia,
  checklistId,
  referencia,
  onClose,
}: {
  pendencia: { id: string; atualizadaEm: string; clienteAvisadoEm?: string | null };
  checklistId: string;
  referencia: string;
  onClose: () => void;
}) {
  const { data: destinos, isLoading } = useDestinosSeparar(pendencia.id);
  const separar = useSepararPendencia();
  const [setorArquivoId, setSetorArquivoId] = useState('');
  const [setorEstruturaId, setSetorEstruturaId] = useState('');
  const [avisarCliente, setAvisarCliente] = useState(true);
  const [comentario, setComentario] = useState('');
  // sugestão da conferência (ficha / itens com problema); o que não foi registrado se descreve aqui
  const [editadoArquivo, setMotivoArquivo] = useState<string | null>(null);
  const [editadoEstrutura, setMotivoEstrutura] = useState<string | null>(null);
  const motivoArquivo = editadoArquivo ?? destinos?.motivoArquivo ?? '';
  const motivoEstrutura = editadoEstrutura ?? destinos?.motivoEstrutura ?? '';
  const pronto = !!setorArquivoId && !!setorEstruturaId && !!motivoArquivo.trim() && !!motivoEstrutura.trim();
  const nome = (id: string) => destinos?.setores.find((s) => s.id === id)?.name ?? '';

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!pronto) return;
    separar.mutate(
      { pendencia, checklistId, setorArquivoId, setorEstruturaId, avisarCliente, comentario: comentario.trim() || undefined, motivoArquivo: motivoArquivo.trim(), motivoEstrutura: motivoEstrutura.trim() },
      {
        onSuccess: () => {
          toast.success(`OP ${referencia}: arquivo com ${nome(setorArquivoId)}, estrutura com ${nome(setorEstruturaId)}`);
          onClose();
        },
        onError: (erro) => toast.error((erro as Error).message),
      },
    );
  }

  const seletor = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <select required aria-label={rotulo} value={valor} onChange={(e) => mudar(e.target.value)} className={inputClasse} style={inputStyle}>
      <option value="">{isLoading ? 'Carregando…' : 'Escolha o setor…'}</option>
      {destinos?.setores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
          {s.id === destinos.setorAtualId ? ' (fica aqui)' : ''}
        </option>
      ))}
    </select>
  );

  const parte = (icone: string, titulo: string, texto: string, mudar: (v: string) => void, exemplo: string, cor: string, children: React.ReactNode) => (
    <div className="rounded-md p-2.5 space-y-2" style={{ background: 'var(--bg-2)', borderLeft: `3px solid ${cor}` }}>
      <div className="text-[12px] font-semibold" style={{ color: 'var(--text-1)' }}>
        <i className={icone} /> {titulo}
      </div>
      <textarea
        required
        aria-label={`Problema de ${titulo.toLowerCase()}`}
        rows={2}
        value={texto}
        onChange={(e) => mudar(e.target.value)}
        placeholder={exemplo}
        maxLength={4000}
        className={`${inputClasse} resize-y text-[12px]`}
        style={inputStyle}
      />
      {children}
    </div>
  );

  return (
    <Modal titulo={`Separar pendência — OP ${referencia}`} onClose={onClose} largura="max-w-lg">
      <form onSubmit={confirmar} className="space-y-3" data-testid="modal-separar">
        <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
          Esta pendência junta problema de <b>arquivo</b> (resolve com o cliente) e de <b>estrutura</b> (resolve com PCP/Comercial). Separe
          em duas: cada uma vai para um setor e anda sozinha no quadro. A OP só é aprovada quando as duas terminarem.
        </p>
        {parte(
          'ri-file-warning-line',
          'Arquivo',
          motivoArquivo,
          setMotivoArquivo,
          'Ex.: imagem em baixa resolução na capa',
          'var(--c-warn)',
          <>
            {seletor('Setor do arquivo', setorArquivoId, setSetorArquivoId)}
            <label className="flex items-start gap-2 text-[12px]" style={{ color: 'var(--text-2)' }}>
              <input type="checkbox" className="mt-0.5" checked={avisarCliente} onChange={(e) => setAvisarCliente(e.target.checked)} />
              <span>
                Precisa avisar o cliente (barra laranja)
                {pendencia.clienteAvisadoEm && ' — já avisado: o aviso segue com o arquivo'}
              </span>
            </label>
          </>,
        )}
        {parte('ri-ruler-2-line', 'Estrutura', motivoEstrutura, setMotivoEstrutura, 'Ex.: nº de páginas não bate — orçado 44, arquivo 43', 'var(--accent)', seletor('Setor da estrutura', setorEstruturaId, setSetorEstruturaId))}
        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Comentário (opcional)
          </span>
          <textarea rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={2000} className={`${inputClasse} resize-y`} style={inputStyle} />
        </label>
        <div className="flex justify-end gap-2">
          <BotaoSecundario type="button" onClick={onClose}>
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={separar.isPending || !pronto}>
            Separar
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}
