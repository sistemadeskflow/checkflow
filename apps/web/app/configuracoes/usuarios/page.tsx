'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import AppShell from '@/components/AppShell';
import AcessosSetorEditor from '@/components/AcessosSetorEditor';
import { BotaoPrimario, Campo, cartaoStyle, inputClasse, inputPequeno, inputStyle } from '@/components/ui/form';
import { useUsers, useCreateUser, useUpdateUser, useDeactivateUser, useReactivateUser, useResetUserPassword, useSectors } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import { ROLES } from '@/lib/rotulos';
import type { ManagedUser, Role } from '@/lib/types';

const PAPEIS = Object.keys(ROLES) as Role[];
const erro = (padrao: string) => (err: unknown) => toast.error(err instanceof ApiError ? err.message : padrao);

export default function UsuariosPage() {
  const { data: users, isLoading } = useUsers();
  const { data: setores } = useSectors();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deactivateUser = useDeactivateUser();
  const reactivateUser = useReactivateUser();
  const resetPassword = useResetUserPassword();

  const vazio = { name: '', email: '', password: '', role: 'USUARIO' as Role, jobTitle: '', sectorId: '' };
  const [form, setForm] = useState(vazio);
  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: '', jobTitle: '', role: 'USUARIO' as Role, sectorId: '' });
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [acessosTargetId, setAcessosTargetId] = useState<string | null>(null);

  const selectSetor = (valor: string, mudar: (v: string) => void, classe = inputClasse) => (
    <select value={valor} onChange={(e) => mudar(e.target.value)} aria-label="Setor" className={classe} style={inputStyle}>
      <option value="">Sem setor</option>
      {setores?.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );

  function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    createUser.mutate(
      { ...form, jobTitle: form.jobTitle || undefined, sectorId: form.sectorId || null },
      {
        onSuccess: () => {
          toast.success('Usuário criado');
          setForm(vazio);
        },
        onError: erro('Erro ao criar usuário'),
      },
    );
  }

  function startEdit(u: ManagedUser) {
    setEditTargetId(u.id);
    setEditForm({ name: u.name, jobTitle: u.jobTitle ?? '', role: u.role, sectorId: u.sectorId ?? '' });
  }

  function submitEdit() {
    if (!editTargetId) return;
    updateUser.mutate(
      { id: editTargetId, name: editForm.name, jobTitle: editForm.jobTitle || undefined, role: editForm.role, sectorId: editForm.sectorId || null },
      {
        onSuccess: () => {
          toast.success('Usuário atualizado');
          setEditTargetId(null);
        },
        onError: erro('Erro ao atualizar'),
      },
    );
  }

  function submitResetPassword() {
    if (!resetTargetId) return;
    if (resetPasswordValue.length < 6) {
      toast.error('A senha precisa ter pelo menos 6 caracteres');
      return;
    }
    resetPassword.mutate(
      { id: resetTargetId, password: resetPasswordValue },
      {
        onSuccess: () => {
          toast.success('Senha redefinida');
          setResetTargetId(null);
          setResetPasswordValue('');
        },
        onError: erro('Erro ao redefinir'),
      },
    );
  }

  function toggleActive(u: ManagedUser) {
    (u.active ? deactivateUser : reactivateUser).mutate(u.id, {
      onSuccess: () => toast.success(u.active ? 'Usuário desativado' : 'Usuário reativado'),
      onError: erro('Erro ao atualizar'),
    });
  }

  const botao = (icone: string, titulo: string, onClick: () => void, cor = 'var(--text-3)') => (
    <button onClick={onClick} title={titulo} className="w-7 h-7 flex items-center justify-center rounded-md" style={{ color: cor }}>
      <i className={`${icone} text-[13px]`} />
    </button>
  );

  return (
    <AppShell title="Usuários">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={submitCreate} className="p-4 rounded-lg h-fit space-y-3" style={cartaoStyle}>
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-1)' }}>
            Novo usuário
          </h2>
          <Campo rotulo="Nome">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClasse} style={inputStyle} />
          </Campo>
          <Campo rotulo="E-mail">
            <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClasse} style={inputStyle} />
          </Campo>
          <Campo rotulo="Cargo">
            <input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} placeholder="Ex.: Arte-finalista" className={inputClasse} style={inputStyle} />
          </Campo>
          <Campo rotulo="Perfil" dica="Gestor e Administrador agem em todos os setores">
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className={inputClasse} style={inputStyle}>
              {PAPEIS.map((r) => (
                <option key={r} value={r}>
                  {ROLES[r]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Setor" dica="Onde o usuário preenche checklists e decide pendências">
            {selectSetor(form.sectorId, (v) => setForm({ ...form, sectorId: v }))}
          </Campo>
          <Campo rotulo="Senha inicial">
            <input required type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputClasse} style={inputStyle} />
          </Campo>
          <BotaoPrimario type="submit" disabled={createUser.isPending} className="w-full">
            Criar usuário
          </BotaoPrimario>
        </form>

        <div className="lg:col-span-2 space-y-2">
          {isLoading && <p style={{ color: 'var(--text-3)' }}>Carregando…</p>}
          {users?.map((u) => (
            <div key={u.id} className="p-3 rounded-lg" style={{ ...cartaoStyle, opacity: u.active ? 1 : 0.55 }}>
              {editTargetId === u.id ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} placeholder="Nome" className={inputPequeno} style={inputStyle} />
                    <input value={editForm.jobTitle} onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })} placeholder="Cargo" className={inputPequeno} style={inputStyle} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as Role })} className={inputPequeno} style={inputStyle}>
                      {PAPEIS.map((r) => (
                        <option key={r} value={r}>
                          {ROLES[r]}
                        </option>
                      ))}
                    </select>
                    {selectSetor(editForm.sectorId, (v) => setEditForm({ ...editForm, sectorId: v }), inputPequeno)}
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={submitEdit} disabled={updateUser.isPending} className="px-2.5 py-1 rounded-md text-[11px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
                      Salvar
                    </button>
                    <button onClick={() => setEditTargetId(null)} className="px-2.5 py-1 rounded-md text-[11px]" style={{ border: '1px solid var(--border)', color: 'var(--text-2)' }}>
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : resetTargetId === u.id ? (
                <div className="space-y-2">
                  <p className="text-[12px]" style={{ color: 'var(--text-2)' }}>
                    Nova senha para {u.name}
                  </p>
                  <input type="password" minLength={6} value={resetPasswordValue} onChange={(e) => setResetPasswordValue(e.target.value)} className={`${inputPequeno} w-full`} style={inputStyle} />
                  <div className="flex gap-1.5">
                    <button onClick={submitResetPassword} disabled={resetPassword.isPending} className="px-2.5 py-1 rounded-md text-[11px] font-medium" style={{ background: 'var(--accent)', color: '#00131c' }}>
                      Redefinir
                    </button>
                    <button
                      onClick={() => {
                        setResetTargetId(null);
                        setResetPasswordValue('');
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px]"
                      style={{ border: '1px solid var(--border)', color: 'var(--text-2)' }}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium truncate" style={{ color: 'var(--text-1)' }}>
                        {u.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-2)', color: 'var(--text-3)' }}>
                        {ROLES[u.role]}
                      </span>
                      {!u.active && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--c-err-dim)', color: 'var(--c-err)' }}>
                          inativo
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-3)' }}>
                      {u.email}
                      {u.jobTitle ? ` · ${u.jobTitle}` : ''}
                      {u.sector ? ` · ${u.sector.name}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {botao('ri-building-2-line', 'Acessos a setores', () => setAcessosTargetId(acessosTargetId === u.id ? null : u.id), acessosTargetId === u.id ? 'var(--accent)' : undefined)}
                    {botao('ri-edit-line', 'Editar', () => startEdit(u))}
                    {botao('ri-key-2-line', 'Redefinir senha', () => {
                      setResetTargetId(u.id);
                      setResetPasswordValue('');
                    })}
                    {botao(u.active ? 'ri-user-unfollow-line' : 'ri-user-follow-line', u.active ? 'Desativar' : 'Reativar', () => toggleActive(u), u.active ? 'var(--c-err)' : 'var(--accent)')}
                  </div>
                </div>
              )}
              {acessosTargetId === u.id && editTargetId !== u.id && <AcessosSetorEditor user={u} onClose={() => setAcessosTargetId(null)} />}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
