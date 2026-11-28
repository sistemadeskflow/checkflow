'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import {
  useClients,
  useCreateClient,
  useUpdateClient,
  useDeactivateClient,
  useReactivateClient,
  useAddClientContact,
  useUpdateClientContact,
  useRemoveClientContact,
} from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import type { Client, ClientContact } from '@/lib/types';

const inputStyle = { background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-1)' };

const EMPTY_CONTACT = { name: '', role: '', email: '', phone: '', isPrimary: false };

function ContactForm({
  clientId,
  contact,
  onDone,
}: {
  clientId: string;
  contact?: ClientContact;
  onDone: () => void;
}) {
  const [form, setForm] = useState(
    contact
      ? { name: contact.name, role: contact.role ?? '', email: contact.email ?? '', phone: contact.phone ?? '', isPrimary: contact.isPrimary }
      : EMPTY_CONTACT,
  );
  const addMutation = useAddClientContact();
  const updateMutation = useUpdateClientContact();
  const pending = addMutation.isPending || updateMutation.isPending;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: form.name,
      role: form.role || undefined,
      email: form.email || undefined,
      phone: form.phone || undefined,
      isPrimary: form.isPrimary,
    };
    const onSuccess = () => {
      toast.success(contact ? 'Contato atualizado' : 'Contato adicionado');
      onDone();
    };
    const onError = (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Erro ao salvar contato');

    if (contact) {
      updateMutation.mutate({ clientId, id: contact.id, ...payload }, { onSuccess, onError });
    } else {
      addMutation.mutate({ clientId, ...payload }, { onSuccess, onError });
    }
  }

  return (
    <form onSubmit={submit} className="p-2.5 rounded-md space-y-1.5" style={{ background: 'var(--bg-2)' }}>
      <div className="grid grid-cols-2 gap-1.5">
        <input
          required
          placeholder="Nome do contato"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
        <input
          placeholder="Função (ex.: Financeiro)"
          value={form.role}
          onChange={(e) => setForm({ ...form, role: e.target.value })}
          className="px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
        <input
          type="email"
          placeholder="E-mail"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
        <input
          placeholder="Telefone"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          className="px-2 py-1.5 rounded-md text-[12px] outline-none"
          style={inputStyle}
        />
      </div>
      <label className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-2)' }}>
        <input type="checkbox" checked={form.isPrimary} onChange={(e) => setForm({ ...form, isPrimary: e.target.checked })} />
        Contato principal
      </label>
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={pending}
          className="px-3 py-1 rounded-md text-[11px] font-medium"
          style={{ background: 'var(--accent)', color: '#00131c' }}
        >
          Salvar
        </button>
        <button type="button" onClick={onDone} className="px-3 py-1 rounded-md text-[11px]" style={{ color: 'var(--text-2)' }}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function ClientDataForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const [form, setForm] = useState({
    cnpjCpf: client.cnpjCpf ?? '',
    address: client.address ?? '',
    observacoes: client.observacoes ?? '',
  });
  const updateMutation = useUpdateClient();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    updateMutation.mutate(
      {
        id: client.id,
        cnpjCpf: form.cnpjCpf || undefined,
        address: form.address || undefined,
        observacoes: form.observacoes || undefined,
      },
      {
        onSuccess: () => {
          toast.success('Cliente atualizado');
          onDone();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao atualizar cliente'),
      },
    );
  }

  return (
    <form onSubmit={submit} className="p-2.5 rounded-md space-y-1.5 mb-2" style={{ background: 'var(--bg-2)' }}>
      <input
        placeholder="CNPJ ou CPF"
        value={form.cnpjCpf}
        onChange={(e) => setForm({ ...form, cnpjCpf: e.target.value })}
        className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
        style={inputStyle}
      />
      <input
        placeholder="Endereço"
        value={form.address}
        onChange={(e) => setForm({ ...form, address: e.target.value })}
        className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none"
        style={inputStyle}
      />
      <textarea
        placeholder="Observações"
        value={form.observacoes}
        onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
        rows={2}
        className="w-full px-2 py-1.5 rounded-md text-[12px] outline-none resize-none"
        style={inputStyle}
      />
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={updateMutation.isPending}
          className="px-3 py-1 rounded-md text-[11px] font-medium"
          style={{ background: 'var(--accent)', color: '#00131c' }}
        >
          Salvar
        </button>
        <button type="button" onClick={onDone} className="px-3 py-1 rounded-md text-[11px]" style={{ color: 'var(--text-2)' }}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function ClientCard({ client }: { client: Client }) {
  const deactivateMutation = useDeactivateClient();
  const reactivateMutation = useReactivateClient();
  const removeContactMutation = useRemoveClientContact();
  const [addingContact, setAddingContact] = useState(false);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editingData, setEditingData] = useState(false);

  const hasExtraData = client.cnpjCpf || client.address || client.observacoes;

  return (
    <div
      data-testid={`cliente-row-${client.name}`}
      className="p-3 rounded-lg"
      style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', opacity: client.active ? 1 : 0.6 }}
    >
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-medium flex items-center gap-1.5" style={{ color: 'var(--text-1)' }}>
          {client.name}
          {!client.active && (
            <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
              Inativo
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setEditingData((v) => !v)}
            className="w-7 h-7 flex items-center justify-center rounded"
            style={{ color: 'var(--text-3)' }}
            title="Dados adicionais (CNPJ/CPF, endereço, observações)"
          >
            <i className="ri-file-list-3-line" />
          </button>
          {client.active ? (
            <button
              type="button"
              onClick={() => deactivateMutation.mutate(client.id)}
              className="w-7 h-7 flex items-center justify-center rounded"
              style={{ color: 'var(--c-err)' }}
              title="Desativar"
            >
              <i className="ri-forbid-line" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => reactivateMutation.mutate(client.id)}
              className="w-7 h-7 flex items-center justify-center rounded"
              style={{ color: 'var(--accent)' }}
              title="Reativar"
            >
              <i className="ri-check-line" />
            </button>
          )}
        </div>
      </div>

      {!editingData && hasExtraData && (
        <div className="mt-1 text-[10px]" style={{ color: 'var(--text-3)' }}>
          {[client.cnpjCpf, client.address].filter(Boolean).join(' · ')}
          {client.observacoes && <div className="mt-0.5">{client.observacoes}</div>}
        </div>
      )}

      {editingData && <div className="mt-2"><ClientDataForm client={client} onDone={() => setEditingData(false)} /></div>}

      <div className="mt-2 space-y-1.5">
        {client.contacts.map((contact) =>
          editingContactId === contact.id ? (
            <ContactForm key={contact.id} clientId={client.id} contact={contact} onDone={() => setEditingContactId(null)} />
          ) : (
            <div key={contact.id} className="flex items-center justify-between p-2 rounded-md text-[12px]" style={{ background: 'var(--bg-2)' }}>
              <div>
                <span style={{ color: 'var(--text-1)' }}>{contact.name}</span>
                {contact.isPrimary && (
                  <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                    Contato principal
                  </span>
                )}
                <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
                  {[contact.role, contact.email, contact.phone].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingContactId(contact.id)}
                  className="w-6 h-6 flex items-center justify-center rounded"
                  style={{ color: 'var(--text-3)' }}
                >
                  <i className="ri-pencil-line text-[12px]" />
                </button>
                <button
                  type="button"
                  onClick={() => confirm(`Remover o contato ?`) && removeContactMutation.mutate({ clientId: client.id, id: contact.id })}
                  className="w-6 h-6 flex items-center justify-center rounded"
                  style={{ color: 'var(--c-err)' }}
                >
                  <i className="ri-delete-bin-line text-[12px]" />
                </button>
              </div>
            </div>
          ),
        )}

        {addingContact ? (
          <ContactForm clientId={client.id} onDone={() => setAddingContact(false)} />
        ) : (
          <button
            type="button"
            onClick={() => setAddingContact(true)}
            className="text-[11px] font-medium"
            style={{ color: 'var(--accent)' }}
          >
            <i className="ri-add-line" /> Adicionar contato
          </button>
        )}
      </div>
    </div>
  );
}

export default function ClientesPage() {
  const { data: clients, isLoading } = useClients();
  const [name, setName] = useState('');
  const [cnpjCpf, setCnpjCpf] = useState('');
  const [address, setAddress] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const createMutation = useCreateClient();

  function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    createMutation.mutate(
      { name, cnpjCpf: cnpjCpf || undefined, address: address || undefined, observacoes: observacoes || undefined },
      {
        onSuccess: () => {
          toast.success('Cliente criado');
          setName('');
          setCnpjCpf('');
          setAddress('');
          setObservacoes('');
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao criar cliente'),
      },
    );
  }

  return (
    <AppShell title="Clientes">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={submitCreate}
          className="p-4 rounded-lg h-fit"
          style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-[13px] font-semibold mb-3" style={{ color: 'var(--text-1)' }}>
            Novo cliente
          </h2>
          <label className="block text-[12px] mb-1" style={{ color: 'var(--text-2)' }}>
            Nome
          </label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full mb-3 px-3 py-2 rounded-md text-[13px] outline-none"
            style={inputStyle}
          />

          <label className="block text-[11px] mb-1" style={{ color: 'var(--text-3)' }}>
            Dados adicionais (CNPJ/CPF, endereço, observações)
          </label>
          <input
            placeholder="CNPJ ou CPF"
            value={cnpjCpf}
            onChange={(e) => setCnpjCpf(e.target.value)}
            className="w-full mb-1.5 px-2 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
          <input
            placeholder="Endereço"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full mb-1.5 px-2 py-1.5 rounded-md text-[12px] outline-none"
            style={inputStyle}
          />
          <textarea
            placeholder="Observações"
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            rows={2}
            className="w-full mb-3 px-2 py-1.5 rounded-md text-[12px] outline-none resize-none"
            style={inputStyle}
          />

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="w-full py-2 rounded-md text-[13px] font-medium"
            style={{ background: 'var(--accent)', color: '#00131c' }}
          >
            Adicionar
          </button>
        </form>

        <div className="lg:col-span-2 space-y-2">
          {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando...</p>}
          {clients?.map((c) => (
            <ClientCard key={c.id} client={c} />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
