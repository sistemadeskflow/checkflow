'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useChangeOwnPassword } from '@/lib/hooks';
import { ApiError } from '@/lib/api';
import Modal from './ui/Modal';
import { Campo, inputClasse, inputStyle, BotaoPrimario } from './ui/form';

export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const changePassword = useChangeOwnPassword();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('A nova senha precisa ter pelo menos 6 caracteres');
      return;
    }
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          toast.success('Senha alterada');
          onClose();
        },
        onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erro ao trocar a senha'),
      },
    );
  }

  return (
    <Modal titulo="Trocar senha" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Campo rotulo="Senha atual">
          <input required type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputClasse} style={inputStyle} />
        </Campo>
        <Campo rotulo="Nova senha">
          <input required type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClasse} style={inputStyle} />
        </Campo>
        <BotaoPrimario type="submit" disabled={changePassword.isPending} className="w-full">
          Salvar
        </BotaoPrimario>
      </form>
    </Modal>
  );
}
