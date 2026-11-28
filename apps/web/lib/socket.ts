'use client';

import { io, type Socket } from 'socket.io-client';

const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3011/api').replace(/\/api\/?$/, '');

let socket: Socket | null = null;

/** Socket singleton — autenticado via cookie httpOnly (mesmo mecanismo do fetch da API). */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
    });
  }
  return socket;
}

/** Fecha e descarta o socket atual — chamado no logout, pra não deixar a conexão em tempo
 * real viva com o cookie da sessão que acabou de ser encerrada. */
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
