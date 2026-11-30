'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import { PASTA_JDF } from '@/components/checklist/OrcadoJdf';
import { INSTALADOR_ABRIR_PASTA } from '@/components/checklist/EnderecoRede';
import { montarPastaAlteracao, montarPastaTrabalho } from '@/lib/pasta-trabalho';
import { useSettings, useTestarPastaJdf, useUpdateSettings, useMessageTemplates, useCreateMessageTemplate, useUpdateMessageTemplate, useDeleteMessageTemplate } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { MessageTemplate, MessageTemplateTrigger } from '@/lib/types';

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };
const EMPTY_TEMPLATE = { name: '', content: '', trigger: '' as MessageTemplateTrigger | '' };
const GATILHO: Record<MessageTemplateTrigger, string> = { PROBLEMA: 'Aviso de problema', SITUACAO: 'Aviso de situação' };
const erro = (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar');

function TriggerBadge({ trigger }: { trigger?: MessageTemplateTrigger | null }) {
  if (!trigger) return null;
  return (
    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full shrink-0" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
      {GATILHO[trigger]}
    </span>
  );
}

function MessageTemplateForm({
  initial,
  onSubmit,
  onCancel,
  pending,
}: {
  initial: typeof EMPTY_TEMPLATE;
  onSubmit: (data: typeof EMPTY_TEMPLATE) => void;
  onCancel?: () => void;
  pending: boolean;
}) {
  const [form, setForm] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(form);
      }}
      className="space-y-2"
    >
      <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nome (ex.: Arquivo com problema)" className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle} />
      <textarea
        required
        value={form.content}
        onChange={(e) => setForm({ ...form, content: e.target.value })}
        placeholder="Olá {cliente}, referente ao trabalho {op}..."
        rows={3}
        className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none resize-none"
        style={inputStyle}
      />
      <select value={form.trigger} onChange={(e) => setForm({ ...form, trigger: e.target.value as MessageTemplateTrigger | '' })} className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle}>
        <option value="">Sem gatilho automático</option>
        <option value="PROBLEMA">{GATILHO.PROBLEMA}</option>
        <option value="SITUACAO">{GATILHO.SITUACAO}</option>
      </select>
      <div className="flex gap-1.5">
        <button type="submit" disabled={pending} className="px-3 py-1.5 rounded-md text-[12px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
          Salvar
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-md text-[12px]" style={{ color: 'var(--text-2)' }}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function MessageTemplatesCard() {
  const { data: templates, isLoading } = useMessageTemplates();
  const createMutation = useCreateMessageTemplate();
  const updateMutation = useUpdateMessageTemplate();
  const deleteMutation = useDeleteMessageTemplate();
  const [editingId, setEditingId] = useState<string | null>(null);
  const dados = (d: typeof EMPTY_TEMPLATE) => ({ name: d.name, content: d.content, trigger: d.trigger || null });

  return (
    <div className="rounded-lg p-4 h-fit" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-1)' }}>
        Mensagens pro cliente (WhatsApp/e-mail)
      </div>
      <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--text-3)' }}>
        Cadastre quantas mensagens quiser. Marque uma como gatilho pra ela ser usada automaticamente no aviso de problema (pendência) ou no aviso
        de situação da OP — as demais ficam disponíveis pra escolher na hora de avisar o cliente.
      </p>
      <p className="text-[10px] mb-3" style={{ color: 'var(--text-3)' }}>
        Tokens disponíveis: {'{cliente} {op} {situacao} {mensagem}'}
      </p>

      {isLoading && <p className="text-[12px]" style={{ color: 'var(--text-3)' }}>Carregando...</p>}

      <div className="space-y-2 mb-3">
        {templates?.map((tpl: MessageTemplate) => (
          <div key={tpl.id} data-testid={`template-row-${tpl.name}`} className="p-2.5 rounded-md" style={{ background: 'var(--bg-2)' }}>
            {editingId === tpl.id ? (
              <MessageTemplateForm
                initial={{ name: tpl.name, content: tpl.content, trigger: tpl.trigger ?? '' }}
                onSubmit={(d) =>
                  updateMutation.mutate(
                    { id: tpl.id, ...dados(d) },
                    {
                      onSuccess: () => {
                        toast.success('Mensagem atualizada');
                        setEditingId(null);
                      },
                      onError: erro,
                    },
                  )
                }
                onCancel={() => setEditingId(null)}
                pending={updateMutation.isPending}
              />
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-medium truncate" style={{ color: 'var(--text-1)' }}>
                      {tpl.name}
                    </span>
                    <TriggerBadge trigger={tpl.trigger} />
                  </div>
                  <p className="text-[11px] mt-0.5 whitespace-pre-wrap" style={{ color: 'var(--text-3)' }}>
                    {tpl.content}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => setEditingId(tpl.id)} className="w-6 h-6 flex items-center justify-center rounded" style={{ color: 'var(--text-3)' }}>
                    <i className="ri-pencil-line text-[12px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(tpl.id, { onSuccess: () => toast.success('Mensagem removida'), onError: erro })}
                    className="w-6 h-6 flex items-center justify-center rounded"
                    style={{ color: 'var(--c-err)' }}
                  >
                    <i className="ri-delete-bin-line text-[12px]" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="p-2.5 rounded-md" style={{ background: 'var(--bg-2)' }}>
        <div className="text-[11px] font-semibold mb-2" style={{ color: 'var(--text-2)' }}>
          Nova mensagem
        </div>
        <MessageTemplateForm
          initial={EMPTY_TEMPLATE}
          onSubmit={(d) => createMutation.mutate(dados(d), { onSuccess: () => toast.success('Mensagem criada'), onError: erro })}
          pending={createMutation.isPending}
        />
      </div>
    </div>
  );
}

function SmtpCard() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const [smtp, setSmtp] = useState({ host: '', port: '', secure: false, user: '', pass: '', from: '' });

  useEffect(() => {
    if (!settings) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o formulário com o dado do servidor quando ele chega (igual ao Deskflow)
    setSmtp({
      host: settings.smtpHost ?? '',
      port: settings.smtpPort ? String(settings.smtpPort) : '',
      secure: !!settings.smtpSecure,
      user: settings.smtpUser ?? '',
      pass: '',
      from: settings.smtpFrom ?? '',
    });
  }, [settings]);

  function saveSmtp() {
    updateSettings.mutate(
      {
        smtpHost: smtp.host,
        smtpPort: smtp.port ? Number(smtp.port) : undefined,
        smtpSecure: smtp.secure,
        smtpUser: smtp.user,
        // em branco = mantém a senha atual (a tela nunca recebe a senha salva)
        ...(smtp.pass ? { smtpPass: smtp.pass } : {}),
        smtpFrom: smtp.from,
      },
      { onSuccess: () => toast.success('Preferência salva'), onError: erro },
    );
  }

  const campo = (rotulo: string, chave: 'host' | 'port' | 'user' | 'from', placeholder: string, type = 'text') => (
    <div>
      <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
        {rotulo}
      </label>
      <input type={type} value={smtp[chave]} onChange={(e) => setSmtp({ ...smtp, [chave]: e.target.value })} placeholder={placeholder} className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle} />
    </div>
  );

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-1)' }}>
        E-mail pra enviar avisos ao cliente
      </div>
      <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--text-3)' }}>
        Conta de e-mail usada pelo botão &quot;Avisar cliente&quot;. Sem isso configurado, só o WhatsApp fica disponível.
      </p>
      <div className="grid grid-cols-2 gap-2 mb-2">
        {campo('Servidor (host)', 'host', 'smtp.gmail.com')}
        {campo('Porta', 'port', '587', 'number')}
      </div>
      <div className="space-y-2 mb-3">
        {campo('Usuário / e-mail', 'user', 'contato@grafica.com')}
        <div>
          <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
            Senha
          </label>
          <input
            type="password"
            value={smtp.pass}
            onChange={(e) => setSmtp({ ...smtp, pass: e.target.value })}
            placeholder={settings?.smtpPassConfigurada ? '•••••• configurada — deixe em branco para manter' : ''}
            autoComplete="new-password"
            className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
        </div>
        {campo('Remetente exibido', 'from', 'Gráfica X <contato@grafica.com>')}
      </div>
      <label className="flex items-center gap-2 text-[12px] mb-3" style={{ color: 'var(--text-2)' }}>
        <input type="checkbox" checked={smtp.secure} onChange={(e) => setSmtp({ ...smtp, secure: e.target.checked })} />
        Conexão segura (SSL/TLS direto — deixe desmarcado para STARTTLS na porta 587)
      </label>
      <button type="button" onClick={saveSmtp} disabled={updateSettings.isPending} className="px-4 py-1.5 rounded-md text-[12px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
        Salvar
      </button>
    </div>
  );
}

function MetricsCard() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const testar = useTestarPastaJdf();
  const [pasta, setPasta] = useState('');
  const emUso = pasta.trim() || PASTA_JDF;

  useEffect(() => {
    if (!settings) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o formulário com o dado do servidor quando ele chega
    setPasta(settings.jdfDir ?? '');
  }, [settings]);

  function testarPasta() {
    testar.mutate(emUso, {
      onSuccess: (r) =>
        r.acessivel
          ? toast.success(`Pasta acessível — ${r.arquivos} JDF${r.arquivos === 1 ? '' : 's'}${r.exemplo ? ` (ex.: ${r.exemplo})` : ''}`)
          : toast.error(`A API não conseguiu abrir a pasta (${r.erro}). Confira o caminho e a permissão da conta do serviço.`),
      onError: erro,
    });
  }

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }} data-testid="config-metrics">
      <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-1)' }}>
        <i className="ri-file-code-line" style={{ color: 'var(--accent)' }} /> Metrics — JDF do orçamento
      </div>
      <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--text-3)' }}>
        Pasta onde o Metrics grava o JDF de cada OP (arquivo <code>M3Job&#123;OP&#125;.jdf</code>). O botão &quot;Buscar no Metrics&quot; da OP lê daqui para
        comparar o orçado com a ficha técnica. Em branco, usa a pasta padrão.
      </p>
      <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }} htmlFor="pasta-jdf">
        Pasta dos JDF
      </label>
      <input
        id="pasta-jdf"
        value={pasta}
        onChange={(e) => setPasta(e.target.value)}
        placeholder={PASTA_JDF}
        className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none font-mono mb-1"
        style={inputStyle}
      />
      <p className="text-[10px] mb-3" style={{ color: 'var(--text-3)' }}>
        Em uso: <span className="font-mono">{settings?.jdfDir || PASTA_JDF}</span>
        {!settings?.jdfDir && ' (padrão)'}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => updateSettings.mutate({ jdfDir: pasta.trim() }, { onSuccess: () => toast.success('Pasta dos JDF salva'), onError: erro })}
          disabled={updateSettings.isPending}
          className="px-4 py-1.5 rounded-md text-[12px] font-medium"
          style={{ background: 'var(--accent)', color: '#00131c' }}
        >
          Salvar
        </button>
        <button type="button" onClick={testarPasta} disabled={testar.isPending} className="px-3 py-1.5 rounded-md text-[12px]" style={{ color: 'var(--text-2)', border: '1px solid var(--border)' }}>
          <i className="ri-plug-line" /> {testar.isPending ? 'Testando…' : 'Testar pasta'}
        </button>
      </div>
    </div>
  );
}

/** Pastas na rede: a recepção e o registro de alteração montam o endereço sozinhos. */
function PastasRedeCard() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const [trabalhos, setTrabalhos] = useState('');
  const [alteracoes, setAlteracoes] = useState('');

  useEffect(() => {
    if (!settings) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o formulário com o dado do servidor quando ele chega
    setTrabalhos(settings.pastaTrabalhos ?? '');
    setAlteracoes(settings.pastaAlteracoes ?? '');
  }, [settings]);

  const exemploOp = montarPastaTrabalho(trabalhos, 'P26657');
  const exemploRev = montarPastaAlteracao(alteracoes, 'P26657', 2, exemploOp || '\\\\servidor\\trabalhos\\P26657');
  const campo = (id: string, rotulo: string, valor: string, mudar: (v: string) => void, placeholder: string, exemplo: string) => (
    <div>
      <label htmlFor={id} className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
        {rotulo}
      </label>
      <input id={id} value={valor} onChange={(e) => mudar(e.target.value)} placeholder={placeholder} className="w-full px-2.5 py-1.5 rounded-md text-[12px] outline-none font-mono" style={inputStyle} />
      <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
        Ex.: <span className="font-mono">{exemplo || '—'}</span>
      </p>
    </div>
  );

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }} data-testid="config-pastas">
      <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-1)' }}>
        <i className="ri-folder-shared-line" style={{ color: 'var(--accent)' }} /> Pastas na rede
      </div>
      <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--text-3)' }}>
        O endereço se monta sozinho com o nº da OP: na Recepção (Nova OP) e no registro de alteração. Use <code>{'{op}'}</code> para pôr o nº da OP no
        meio do caminho e <code>{'{rev}'}</code> para o nº da revisão. Sempre dá para editar o endereço na hora.
      </p>
      <div className="space-y-3 mb-3">
        {campo('pasta-trabalhos', 'Pasta dos trabalhos (OP)', trabalhos, setTrabalhos, '\\\\serverprinergy\\AraxiVolume_SERVERPRINERGY_R\\Jobs', exemploOp)}
        {campo('pasta-alteracoes', 'Pasta das alterações (em branco = pasta da OP + \\REVn)', alteracoes, setAlteracoes, '\\\\servidor\\Alteracoes\\{op}\\REV{rev}', exemploRev)}
      </div>
      <p className="text-[11px] leading-relaxed mb-3 p-2 rounded-md" style={{ background: 'var(--bg-2)', color: 'var(--text-2)' }}>
        <i className="ri-folder-open-line" style={{ color: 'var(--accent)' }} /> <b>Botão &quot;Abrir&quot; (abre a pasta no Explorer):</b> o navegador não abre pastas da
        rede sozinho, então cada computador precisa do abridor do CheckFlow, instalado <b>uma vez</b>, sem administrador.{' '}
        <a href={INSTALADOR_ABRIR_PASTA} download style={{ color: 'var(--accent)' }} className="underline">
          Baixar instalar-abrir-pasta.cmd
        </a>{' '}
        e dar dois cliques. Na primeira vez, o navegador pergunta se pode abrir o CheckFlow: marque &quot;sempre permitir&quot;.
      </p>
      <button
        type="button"
        onClick={() =>
          updateSettings.mutate({ pastaTrabalhos: trabalhos.trim(), pastaAlteracoes: alteracoes.trim() }, { onSuccess: () => toast.success('Pastas salvas'), onError: erro })
        }
        disabled={updateSettings.isPending}
        className="px-4 py-1.5 rounded-md text-[12px] font-medium"
        style={{ background: 'var(--accent)', color: '#00131c' }}
      >
        Salvar
      </button>
    </div>
  );
}

function AlertaAlteracoesCard() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const [horas, setHoras] = useState('3');
  const [dias, setDias] = useState('7');

  useEffect(() => {
    if (!settings?.alertaAlteracaoHoras) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega o formulário com o dado do servidor quando ele chega
    setHoras(String(settings.alertaAlteracaoHoras));
    setDias(String(settings.diasConcluidasAlteracao ?? 7));
  }, [settings]);

  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-1)' }}>
        <i className="ri-alarm-warning-line" style={{ color: 'var(--c-err)' }} /> Quadro de alterações
      </div>
      <p className="text-[11px] leading-relaxed mb-3" style={{ color: 'var(--text-3)' }}>
        Alteração recebida sem ninguém assumir fica amarela na metade desse tempo e vermelha quando passa dele. As concluídas saem do quadro depois dos
        dias abaixo e continuam no histórico (botão &quot;Ver mais antigas / filtrar&quot;).
      </p>
      <div className="flex items-end gap-2">
        <label className="block">
          <span className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
            Vermelho após (horas)
          </span>
          <input
            type="number"
            min={1}
            max={168}
            value={horas}
            onChange={(e) => setHoras(e.target.value)}
            aria-label="Vermelho após (horas)"
            className="w-24 px-2.5 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
        </label>
        <label className="block">
          <span className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
            Concluídas no quadro (dias)
          </span>
          <input
            type="number"
            min={1}
            max={90}
            value={dias}
            onChange={(e) => setDias(e.target.value)}
            aria-label="Concluídas no quadro (dias)"
            className="w-24 px-2.5 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            updateSettings.mutate({ alertaAlteracaoHoras: Number(horas), diasConcluidasAlteracao: Number(dias) }, { onSuccess: () => toast.success('Quadro de alterações salvo'), onError: erro })
          }
          disabled={updateSettings.isPending || !(Number(horas) >= 1) || !(Number(dias) >= 1 && Number(dias) <= 90)}
          className="px-4 py-1.5 rounded-md text-[12px] font-medium"
          style={{ background: 'var(--accent)', color: '#00131c' }}
        >
          Salvar
        </button>
      </div>
    </div>
  );
}

export default function ConfiguracoesGeraisPage() {
  const { user } = useAuth();
  return (
    <AppShell title="Configurações Gerais">
      <div className="max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <MessageTemplatesCard />
        {user?.role === 'ADMIN' && (
          <div className="space-y-4">
            <SmtpCard />
            <PastasRedeCard />
            <MetricsCard />
            <AlertaAlteracoesCard />
          </div>
        )}
      </div>
    </AppShell>
  );
}
