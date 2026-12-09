'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAdicionarImagem, useAprovacaoCliente, useAprovacoes } from '@/lib/hooks';
import { dataHora } from '@/lib/rotulos';
import { ESTADO, MEIO, nomeVersao, RESULTADO, type AprovacaoCliente as Aprovacao, type MeioAprovacao, type ResultadoAprovacao } from '@/lib/aprovacao';
import type { ChecklistDetalhe } from '@/lib/types';
import Modal from '@/components/ui/Modal';
import { BotaoPrimario, BotaoSecundario, cartaoStyle, inputClasse, inputStyle } from '@/components/ui/form';

const TAMANHO_MAXIMO = 8 * 1024 * 1024;

/** "2026-12-08T09:30" no fuso do computador (valor do <input type="datetime-local">) */
function agoraLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function lerComoDataUrl(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result as string);
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

/** O meio sugerido vem do "Modo de aprovação" marcado na ficha técnica. */
function meioSugerido(checklist: ChecklistDetalhe): MeioAprovacao {
  const f = checklist.ficha as { modoInsite?: boolean; modoProvaCor?: boolean; modoProvaMontada?: boolean; modoPrototipo?: boolean } | null;
  if (f?.modoInsite) return 'INSITE';
  if (f?.modoProvaCor) return 'PROVA_COR';
  if (f?.modoProvaMontada) return 'PROVA_MONTADA';
  if (f?.modoPrototipo) return 'PROTOTIPO';
  return 'EMAIL';
}

/**
 * Aprovação do cliente na OP: situação atual (aprovado, aguardando, nova REV…), botão para
 * registrar e o histórico com comprovantes. Substitui a ficha técnica impressa assinada.
 */
export default function AprovacaoCliente({ checklist }: { checklist: ChecklistDetalhe }) {
  const { user } = useAuth();
  const { data } = useAprovacoes(checklist.id);
  const [registrando, setRegistrando] = useState(false);
  const [desfazendo, setDesfazendo] = useState<Aprovacao | null>(null);
  // quem pode: setores liberados em Configurações › Setores (a API decide)
  const podeRegistrar = !!data?.podeRegistrar && checklist.status !== 'CANCELADO';
  const gestao = user?.role === 'ADMIN' || user?.role === 'GESTOR';

  if (!data) return null;
  const estado = ESTADO[data.estado];
  const vigente = data.aprovacoes.find((a) => a.id === data.vigenteId);

  return (
    <div className="rounded-lg" style={cartaoStyle} data-testid="aprovacao-cliente" data-estado={data.estado}>
      <div className="p-3 space-y-2" style={{ borderBottom: data.aprovacoes.length ? '1px solid var(--border)' : undefined }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Aprovação do cliente
          </span>
          <span className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            versão atual: <b>{nomeVersao(data.revisaoAtual)}</b>
          </span>
        </div>
        <div
          className="flex items-start gap-2 p-2 rounded-md text-[12px]"
          style={{ background: `color-mix(in srgb, ${estado.cor} 12%, transparent)`, color: 'var(--text-1)' }}
          data-testid="aprovacao-situacao"
        >
          <i className={`${estado.icone} text-[15px]`} style={{ color: estado.cor }} />
          <div className="min-w-0">
            <div className="font-semibold" style={{ color: estado.cor }}>
              {estado.rotulo}
              {data.estado === 'NOVA_REV' && ` (${nomeVersao(data.revisaoAtual)})`}
            </div>
            {vigente && (
              <div style={{ color: 'var(--text-2)' }}>
                {data.estado === 'NOVA_REV' ? 'Última: ' : ''}
                {vigente.aprovadorNome} · {MEIO[vigente.meio].rotulo} · {dataHora(vigente.aprovadoEm)} · {nomeVersao(vigente.revisao)}
              </div>
            )}
          </div>
        </div>
        {podeRegistrar && (
          <button
            type="button"
            onClick={() => setRegistrando(true)}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-[12px] font-medium"
            style={{ background: 'color-mix(in srgb, var(--c-success) 12%, transparent)', color: 'var(--c-success)', border: '1px solid color-mix(in srgb, var(--c-success) 35%, transparent)' }}
          >
            <i className="ri-shield-check-line" /> Registrar aprovação do cliente
          </button>
        )}
      </div>

      {data.aprovacoes.length > 0 && (
        <ul className="p-3 space-y-3" data-testid="aprovacao-historico">
          {data.aprovacoes.map((a) => {
            const r = RESULTADO[a.resultado];
            const desfeita = !!a.desfeitaEm;
            const podeDesfazer = !desfeita && (a.registradoPor.id === user?.id || gestao);
            return (
              <li key={a.id} className="text-[12px]" style={{ opacity: desfeita ? 0.55 : 1 }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium" style={{ color: r.cor, textDecoration: desfeita ? 'line-through' : undefined }}>
                      <i className={r.icone} /> {r.rotulo} — {nomeVersao(a.revisao)}
                    </div>
                    <div style={{ color: 'var(--text-2)' }}>
                      <i className={MEIO[a.meio].icone} /> {MEIO[a.meio].rotulo} · por <b>{a.aprovadorNome}</b> · {dataHora(a.aprovadoEm)}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-3)' }}>
                      registrado por {a.registradoPor.name} em {dataHora(a.registradoEm)}
                    </div>
                    {a.observacao && (
                      <p className="mt-1 px-2 py-1 rounded-md" style={{ background: 'var(--bg-2)', color: 'var(--text-1)' }}>
                        {a.observacao}
                      </p>
                    )}
                    {desfeita && (
                      <p className="mt-1 text-[11px]" style={{ color: 'var(--c-err)' }}>
                        Desfeito por {a.desfeitaPorNome} em {dataHora(a.desfeitaEm!)}: {a.motivoDesfeita}
                      </p>
                    )}
                  </div>
                  {podeDesfazer && (
                    <button type="button" onClick={() => setDesfazendo(a)} className="shrink-0 underline text-[10px]" style={{ color: 'var(--text-3)' }}>
                      desfazer
                    </button>
                  )}
                </div>
                {a.imagens.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {a.imagens.map((img) => (
                      <a
                        key={img.id}
                        href={`${apiUrl()}/checklists/${checklist.id}/imagens/${img.id}`}
                        target="_blank"
                        rel="noreferrer"
                        title={img.legenda || 'Comprovante'}
                        className="block w-16 h-16 rounded overflow-hidden"
                        style={{ border: '1px solid var(--border)', background: '#fff' }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`${apiUrl()}/checklists/${checklist.id}/imagens/${img.id}`} alt={img.legenda || 'Comprovante'} className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {registrando && <ModalRegistrar checklist={checklist} revisaoAtual={data.revisaoAtual} onClose={() => setRegistrando(false)} />}
      {desfazendo && <ModalDesfazer checklistId={checklist.id} aprovacao={desfazendo} onClose={() => setDesfazendo(null)} />}
    </div>
  );
}

function ModalRegistrar({ checklist, revisaoAtual, onClose }: { checklist: ChecklistDetalhe; revisaoAtual: number; onClose: () => void }) {
  const { registrar } = useAprovacaoCliente(checklist.id);
  const adicionarImagem = useAdicionarImagem(checklist.id);
  const contatos = checklist.client.contacts ?? [];
  const [resultado, setResultado] = useState<ResultadoAprovacao>('APROVADO');
  const [meio, setMeio] = useState<MeioAprovacao>(() => meioSugerido(checklist));
  const [quando, setQuando] = useState(agoraLocal);
  const [contatoId, setContatoId] = useState(contatos.find((c) => c.isPrimary)?.id ?? contatos[0]?.id ?? '');
  const [nome, setNome] = useState('');
  const [revisao, setRevisao] = useState(revisaoAtual);
  const [observacao, setObservacao] = useState('');
  const [comprovantes, setComprovantes] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const seletor = useRef<HTMLInputElement>(null);
  const precisaObs = resultado !== 'APROVADO';

  function anexar(arquivos: File[]) {
    const imagens = arquivos.filter((a) => a.type.startsWith('image/'));
    const grandes = imagens.filter((a) => a.size > TAMANHO_MAXIMO);
    if (grandes.length) toast.error('Imagem maior que 8 MB não entra');
    if (!imagens.length && arquivos.length) toast.error('Só imagens (print ou foto) — PNG, JPG, WebP ou GIF');
    setComprovantes((atual) => [...atual, ...imagens.filter((a) => a.size <= TAMANHO_MAXIMO)]);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      const criada = await registrar.mutateAsync({
        resultado,
        meio,
        aprovadoEm: new Date(quando).toISOString(),
        aprovadorContatoId: contatoId || undefined,
        aprovadorNome: contatoId ? undefined : nome.trim(),
        revisao,
        observacao: observacao.trim() || undefined,
      });
      // comprovantes depois do registro (ficam ligados a ele)
      let falhas = 0;
      for (const arquivo of comprovantes) {
        try {
          await adicionarImagem.mutateAsync({ base64: await lerComoDataUrl(arquivo), legenda: `Comprovante — ${MEIO[meio].rotulo}`, aprovacaoId: criada.id });
        } catch {
          falhas++;
        }
      }
      const extra = criada.pendenciasEncerradas ? ' — pendência do arquivo encerrada' : '';
      toast.success(`${RESULTADO[resultado].rotulo} registrado (${nomeVersao(revisao)})${extra}`);
      if (falhas) toast.error(`${falhas} comprovante(s) não foram anexados — anexe de novo pelos prints da OP`);
      if (resultado === 'REPROVADO') toast.info('Registre o que o cliente pediu em "Alterações do cliente" (nova REV)');
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erro ao registrar a aprovação');
    } finally {
      setEnviando(false);
    }
  }

  const opcao = (ativo: boolean, cor = 'var(--accent)') => ({
    background: ativo ? `color-mix(in srgb, ${cor} 15%, transparent)` : 'var(--bg-2)',
    color: ativo ? cor : 'var(--text-2)',
    border: `1px solid ${ativo ? cor : 'var(--border)'}`,
  });

  return (
    <Modal titulo={`Aprovação do cliente — OP ${checklist.referencia}`} onClose={onClose} largura="max-w-lg">
      <form
        onSubmit={salvar}
        onPaste={(e) => {
          const arquivos = Array.from(e.clipboardData.files);
          if (arquivos.length) {
            e.preventDefault();
            anexar(arquivos);
          }
        }}
        className="space-y-3"
        data-testid="modal-aprovacao"
      >
        <div className="grid grid-cols-3 gap-1.5">
          {(Object.keys(RESULTADO) as ResultadoAprovacao[]).map((r) => (
            <button key={r} type="button" onClick={() => setResultado(r)} className="px-2 py-2 rounded-md text-[12px] font-medium" style={opcao(resultado === r, RESULTADO[r].cor)}>
              <i className={RESULTADO[r].icone} /> {r === 'REPROVADO' ? 'Reprovado' : RESULTADO[r].rotulo}
            </button>
          ))}
        </div>

        <div>
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Como o cliente aprovou
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MEIO) as MeioAprovacao[]).map((m) => (
              <button key={m} type="button" onClick={() => setMeio(m)} className="px-2 py-1 rounded-md text-[12px]" style={opcao(meio === m)}>
                <i className={MEIO[m].icone} /> {MEIO[m].rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
              Quando
            </span>
            <input type="datetime-local" required value={quando} max={agoraLocal()} onChange={(e) => setQuando(e.target.value)} className={inputClasse} style={inputStyle} />
          </label>
          <label className="block">
            <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
              Versão aprovada
            </span>
            <select value={revisao} onChange={(e) => setRevisao(Number(e.target.value))} className={inputClasse} style={inputStyle}>
              {Array.from({ length: revisaoAtual + 1 }, (_, i) => revisaoAtual - i).map((n) => (
                <option key={n} value={n}>
                  {nomeVersao(n)}
                  {n === revisaoAtual ? ' (atual)' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Quem aprovou no cliente
          </span>
          {contatos.length > 0 && (
            <select aria-label="Contato que aprovou" value={contatoId} onChange={(e) => setContatoId(e.target.value)} className={`${inputClasse} mb-1.5`} style={inputStyle}>
              {contatos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.role ? ` — ${c.role}` : ''}
                </option>
              ))}
              <option value="">Outra pessoa (digitar o nome)</option>
            </select>
          )}
          {!contatoId && (
            <input aria-label="Nome de quem aprovou" required value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} placeholder="Nome de quem aprovou" className={inputClasse} style={inputStyle} />
          )}
        </label>

        <label className="block">
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Observação{precisaObs ? (resultado === 'REPROVADO' ? ' — o que o cliente pediu para mudar' : ' — qual a ressalva') : ' (opcional)'}
          </span>
          <textarea rows={2} required={precisaObs} value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={2000} className={`${inputClasse} resize-y`} style={inputStyle} />
        </label>

        <div>
          <span className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Comprovante (opcional) — print do e-mail/InSite ou foto da prova assinada
          </span>
          <div
            role="button"
            tabIndex={0}
            onClick={() => seletor.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              anexar(Array.from(e.dataTransfer.files));
            }}
            className="p-3 rounded-md text-center text-[12px] cursor-pointer"
            style={{ border: '1px dashed var(--border)', color: 'var(--text-3)' }}
          >
            <i className="ri-image-add-line" /> Cole com <b>Ctrl+V</b>, arraste ou clique para escolher
          </div>
          <input
            ref={seletor}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Escolher comprovante"
            onChange={(e) => {
              anexar(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          {comprovantes.length > 0 && (
            <ul className="mt-1.5 space-y-1 text-[11px]" style={{ color: 'var(--text-2)' }}>
              {comprovantes.map((c, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    <i className="ri-image-line" /> {c.name || `print ${i + 1}`} ({Math.ceil(c.size / 1024)} KB)
                  </span>
                  <button type="button" onClick={() => setComprovantes((l) => l.filter((_, j) => j !== i))} className="underline" style={{ color: 'var(--text-3)' }}>
                    tirar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {resultado !== 'REPROVADO' && (
          <p className="text-[11px]" style={{ color: 'var(--text-3)' }}>
            <i className="ri-information-line" /> Se houver pendência do arquivo aberta (esperando o cliente), ela é encerrada.
          </p>
        )}

        <div className="flex justify-end gap-2">
          <BotaoSecundario type="button" onClick={onClose}>
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Registrar'}
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}

function ModalDesfazer({ checklistId, aprovacao, onClose }: { checklistId: string; aprovacao: Aprovacao; onClose: () => void }) {
  const { desfazer } = useAprovacaoCliente(checklistId);
  const [motivo, setMotivo] = useState('');
  return (
    <Modal titulo="Desfazer registro de aprovação" onClose={onClose} largura="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          desfazer.mutate(
            { id: aprovacao.id, motivo: motivo.trim() },
            {
              onSuccess: () => {
                toast.success('Registro desfeito — continua no histórico');
                onClose();
              },
              onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao desfazer'),
            },
          );
        }}
        className="space-y-3"
      >
        <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
          {RESULTADO[aprovacao.resultado].rotulo} por <b>{aprovacao.aprovadorNome}</b> em {dataHora(aprovacao.aprovadoEm)}. O registro sai da situação da OP, mas fica no
          histórico com o motivo. Pendência que ele encerrou não reabre sozinha.
        </p>
        <textarea
          autoFocus
          required
          minLength={3}
          rows={2}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Por que está desfazendo (ex.: registrei na OP errada)"
          className={`${inputClasse} resize-y`}
          style={inputStyle}
        />
        <div className="flex justify-end gap-2">
          <BotaoSecundario type="button" onClick={onClose}>
            Cancelar
          </BotaoSecundario>
          <BotaoPrimario type="submit" disabled={desfazer.isPending}>
            Desfazer
          </BotaoPrimario>
        </div>
      </form>
    </Modal>
  );
}
