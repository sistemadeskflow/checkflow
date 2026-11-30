'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import CartaoAlteracao from '@/components/alteracoes/CartaoAlteracao';
import ExecutarAlteracao from '@/components/alteracoes/ExecutarAlteracao';
import HistoricoAlteracoes from '@/components/alteracoes/HistoricoAlteracoes';
import RegistrarAlteracao from '@/components/alteracoes/RegistrarAlteracao';
import Modal from '@/components/ui/Modal';
import { nivelAlerta } from '@/lib/alteracoes';
import { useQuadroAlteracoes } from '@/lib/hooks';
import type { StatusAlteracao } from '@/lib/types';

const COLUNAS: { status: StatusAlteracao; titulo: string; icone: string; vazio: string }[] = [
  { status: 'RECEBIDA', titulo: 'Recebidas — aguardando', icone: 'ri-inbox-line', vazio: 'Nenhuma alteração esperando' },
  { status: 'EM_EXECUCAO', titulo: 'Em execução', icone: 'ri-tools-line', vazio: 'Ninguém executando agora' },
  { status: 'CONCLUIDA', titulo: 'Concluídas', icone: 'ri-checkbox-circle-line', vazio: 'Nada concluído nos últimos dias' },
];

/** Quadro de alterações do cliente: a pré-impressão assume, executa e descreve o que fez. */
export default function QuadroAlteracoesPage() {
  const { data, isLoading } = useQuadroAlteracoes();
  const [agora, setAgora] = useState(() => Date.now());
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [vendoHistorico, setVendoHistorico] = useState(false);

  // o tempo de espera anda sozinho (e o cartão fica vermelho na hora certa)
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const alertaHoras = data?.alertaHoras ?? 3;
  const diasConcluidas = data?.diasConcluidas ?? 7;
  const todas = data?.alteracoes ?? [];
  const atrasadas = todas.filter((a) => nivelAlerta(a, agora, alertaHoras) === 'atrasada').length;
  const aberta = todas.find((a) => a.id === abertaId);
  const porStatus = (s: StatusAlteracao) => {
    const lista = todas.filter((a) => a.status === s);
    // concluídas: mais recentes primeiro; abertas: mais antigas primeiro (já vêm assim)
    return s === 'CONCLUIDA' ? [...lista].sort((x, y) => (y.concluidaEm ?? '').localeCompare(x.concluidaEm ?? '')) : lista;
  };

  return (
    <AppShell title="Alterações do cliente">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap text-[12px]" style={{ color: 'var(--text-2)' }}>
            {atrasadas > 0 ? (
              <span className="px-2.5 py-1 rounded-full font-semibold" style={{ background: 'var(--c-err-dim)', color: 'var(--c-err)' }} data-testid="atrasadas">
                <i className="ri-alarm-warning-fill" /> {atrasadas} aguardando há mais de {alertaHoras} h
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                <i className="ri-check-line" /> nenhuma passou de {alertaHoras} h
              </span>
            )}
            <span style={{ color: 'var(--text-3)' }}>Amarelo a partir de {alertaHoras / 2} h, vermelho a partir de {alertaHoras} h sem ninguém assumir.</span>
          </div>
          <button type="button" onClick={() => setRegistrando(true)} className="px-4 py-2 rounded-md text-[13px] font-semibold" style={{ background: 'var(--c-warn)', color: '#1a1200' }}>
            <i className="ri-file-edit-line" /> Registrar alteração
          </button>
        </div>

        {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando...</p>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
          {COLUNAS.map((col) => {
            const lista = porStatus(col.status);
            return (
              <section key={col.status} className="rounded-lg p-2.5 space-y-2" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }} data-coluna-alteracao={col.status}>
                <h2 className="text-[12px] font-semibold flex items-center justify-between px-1" style={{ color: 'var(--text-1)' }}>
                  <span>
                    <i className={col.icone} /> {col.titulo}
                    {col.status === 'CONCLUIDA' && ` (${diasConcluidas} dias)`}
                  </span>
                  <span className="text-[11px] px-1.5 rounded-full" style={{ background: 'var(--bg-1)', color: 'var(--text-3)' }}>
                    {lista.length}
                  </span>
                </h2>
                {lista.length === 0 && (
                  <p className="text-[11px] px-1 py-3 text-center" style={{ color: 'var(--text-3)' }}>
                    {col.status === 'CONCLUIDA' ? `Nada concluído nos últimos ${diasConcluidas} dias` : col.vazio}
                  </p>
                )}
                {lista.map((a) => (
                  <CartaoAlteracao key={a.id} a={a} agora={agora} alertaHoras={alertaHoras} onAbrir={() => setAbertaId(a.id)} />
                ))}
                {col.status === 'CONCLUIDA' && (
                  <button
                    type="button"
                    onClick={() => setVendoHistorico((v) => !v)}
                    className="w-full text-[11px] py-1.5 rounded-md"
                    style={{ color: 'var(--accent)', border: '1px dashed var(--border)' }}
                  >
                    <i className="ri-history-line" /> {vendoHistorico ? 'Fechar histórico' : 'Ver mais antigas / filtrar'}
                  </button>
                )}
              </section>
            );
          })}
        </div>

        {vendoHistorico && <HistoricoAlteracoes />}
      </div>

      {aberta && <ExecutarAlteracao key={`${aberta.id}-${aberta.status}`} alteracao={aberta} onClose={() => setAbertaId(null)} />}
      {registrando && (
        <Modal titulo="Registrar alteração do cliente" onClose={() => setRegistrando(false)} largura="max-w-2xl">
          <RegistrarAlteracao onDone={() => setRegistrando(false)} />
        </Modal>
      )}
    </AppShell>
  );
}
