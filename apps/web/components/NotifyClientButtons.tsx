'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useNotifyClient, useMessageTemplates, usePermissaoSetor } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import { renderTemplate, DEFAULT_TEMPLATE_PROBLEMA, DEFAULT_TEMPLATE_SITUACAO } from '@/lib/messageTemplates';
import type { ClientContact } from '@/lib/types';

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };

interface Section {
  key: string;
  label: string;
  text: string;
}

interface PanelProps {
  checklistId: string;
  op: string;
  client?: { name: string; contacts: ClientContact[] } | null;
  templateType: 'PROBLEMA' | 'SITUACAO';
  /** Situação atual do checklist — usada no token {situacao}. */
  situacao?: string;
  /** Textos para compor o {mensagem} do aviso de problema — a pessoa escolhe quais entram.
   * Se omitido, {mensagem} vira um campo de observação livre. */
  sections?: Section[];
  onSent?: () => void;
}

function buildMensagem(sections: Section[], checked: Record<string, boolean>) {
  const included = sections.filter((s) => checked[s.key]);
  if (included.length <= 1) return included.map((s) => s.text).join('');
  return included.map((s) => `${s.label}:\n${s.text}`).join('\n\n');
}

/** Compositor do aviso (contato, modelo, texto, WhatsApp/e-mail) — extraído do Deskflow. */
function NotifyClientPanel({ checklistId, op, client, templateType, situacao, sections, onSent }: PanelProps) {
  const { data: templates } = useMessageTemplates();
  const notifyMutation = useNotifyClient();
  const available = (sections ?? []).filter((s) => s.text.trim());

  // O modelo marcado com o gatilho entra por padrão; a pessoa pode trocar antes de enviar.
  const defaultContent = templateType === 'PROBLEMA' ? DEFAULT_TEMPLATE_PROBLEMA : DEFAULT_TEMPLATE_SITUACAO;
  const triggered = templates?.find((tpl) => tpl.trigger === templateType);
  const options = [{ id: '__default__', name: 'Modelo padrão', content: triggered?.content ?? defaultContent }, ...(templates ?? [])];

  const [templateId, setTemplateId] = useState(triggered?.id ?? '__default__');
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(available.map((s) => [s.key, true])));
  const [observacao, setObservacao] = useState('');
  // null = mensagem montada automaticamente (recalculada a cada desenho); editar à mão fixa o texto
  const [messageEditada, setMessage] = useState<string | null>(null);
  const [contactId, setContactId] = useState('');

  const contacts = client?.contacts ?? [];
  const contactable = contacts.filter((c) => c.email || c.phone);
  const selected = contactable.find((c) => c.id === contactId) ?? contactable.find((c) => c.isPrimary) ?? contactable[0];

  const content = options.find((o) => o.id === templateId)?.content ?? defaultContent;
  const mensagemAuto = renderTemplate(content, {
    cliente: client?.name,
    op,
    situacao,
    mensagem: sections ? buildMensagem(available, checked) : observacao,
  });
  const message = messageEditada ?? mensagemAuto;

  if (sections && available.length === 0) return null;

  if (contactable.length === 0) {
    return (
      <div className="p-2.5 rounded-md text-[11px]" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
        Nenhum contato com e-mail ou telefone cadastrado pra este cliente.
      </div>
    );
  }

  function sendWhatsapp() {
    if (!selected?.phone) return;
    const digits = selected.phone.replace(/\D/g, '');
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    // o envio é manual (WhatsApp de quem avisa) — registra "abriu o link" como avisado
    notifyMutation.mutate({ checklistId, channel: 'WHATSAPP', contactId: selected.id, message }, { onSuccess: () => onSent?.() });
  }

  function sendEmail() {
    if (!selected?.email) return;
    notifyMutation.mutate(
      { checklistId, channel: 'EMAIL', contactId: selected.id, subject: `OP ${op}`, message },
      {
        onSuccess: () => {
          toast.success('E-mail enviado');
          onSent?.();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao enviar e-mail'),
      },
    );
  }

  return (
    <div className="space-y-1.5">
      {contactable.length > 1 && (
        <select value={selected?.id ?? ''} onChange={(e) => setContactId(e.target.value)} className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none" style={inputStyle}>
          {contactable.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.role ? ` — ${c.role}` : ''}
            </option>
          ))}
        </select>
      )}
      {options.length > 1 && (
        <select
          value={templateId}
          onChange={(e) => {
            setTemplateId(e.target.value);
            setMessage(null);
          }}
          className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
      {sections && available.length > 1 && (
        <div className="flex flex-wrap gap-2.5">
          {available.map((s) => (
            <label key={s.key} className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-2)' }}>
              <input
                type="checkbox"
                checked={!!checked[s.key]}
                onChange={() => {
                  setChecked({ ...checked, [s.key]: !checked[s.key] });
                  setMessage(null);
                }}
              />
              {s.label}
            </label>
          ))}
        </div>
      )}
      {!sections && (
        <input
          value={observacao}
          onChange={(e) => {
            setObservacao(e.target.value);
            setMessage(null);
          }}
          placeholder="Observação (opcional)"
          className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
      )}
      <textarea
        aria-label="Mensagem"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={4}
        className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none resize-none"
        style={inputStyle}
      />
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={sendWhatsapp}
          disabled={!selected?.phone}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium disabled:opacity-40"
          style={{ background: 'color-mix(in srgb, #25D366 20%, transparent)', color: '#1DA851' }}
        >
          <i className="ri-whatsapp-line" /> Enviar por WhatsApp
        </button>
        <button
          type="button"
          onClick={sendEmail}
          disabled={!selected?.email || notifyMutation.isPending}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium disabled:opacity-40"
          style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}
        >
          <i className="ri-mail-send-line" /> Enviar por e-mail
        </button>
      </div>
    </div>
  );
}

/** Botão que expande o compositor inline — usado na pendência (aviso de problema). */
export default function NotifyClientButtons(props: Omit<PanelProps, 'templateType'>) {
  const podeAvisar = usePermissaoSetor('avisaCliente');
  const [open, setOpen] = useState(false);
  const available = (props.sections ?? []).filter((s) => s.text.trim());
  if (props.sections && available.length === 0) return null;

  // só quem executa em setor que fala com o cliente (Configurações › Setores)
  if (!podeAvisar) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium"
        style={{ background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)' }}
      >
        <i className="ri-notification-3-line" /> Avisar cliente
      </button>
    );
  }

  return (
    <div className="p-2.5 rounded-md" style={{ background: 'var(--bg-2)' }}>
      <NotifyClientPanel {...props} templateType="PROBLEMA" onSent={() => setOpen(false)} />
      <button type="button" onClick={() => setOpen(false)} className="mt-1.5 px-2.5 py-1 rounded-md text-[11px]" style={{ color: 'var(--text-3)' }}>
        Fechar
      </button>
    </div>
  );
}

/** Modal "Avisar cliente" com a situação atual do checklist (recebido, em conferência, aprovado…). */
export function NotifyClientModal({ onClose, ...props }: Omit<PanelProps, 'templateType' | 'sections'> & { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Avisar cliente" className="w-full max-w-md rounded-lg p-5" style={{ background: 'var(--bg-0)', border: '1px solid var(--border)' }}>
        <div className="flex items-center gap-2 mb-1">
          <i className="ri-notification-3-line text-lg" style={{ color: 'var(--accent)' }} />
          <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Avisar cliente — {props.op}
          </h2>
        </div>
        <p className="text-[11px] mb-3" style={{ color: 'var(--text-3)' }}>
          {props.situacao}
        </p>
        <NotifyClientPanel {...props} templateType="SITUACAO" onSent={onClose} />
        <button type="button" onClick={onClose} className="w-full mt-2 py-2 rounded-md text-[13px]" style={{ background: 'var(--bg-2)', color: 'var(--text-2)', border: '1px solid var(--border)' }}>
          Fechar
        </button>
      </div>
    </div>
  );
}
