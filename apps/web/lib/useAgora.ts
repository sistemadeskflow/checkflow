import { useEffect, useState } from 'react';

/** "Agora" que se atualiza sozinho a cada `intervaloMs` — pra o que depende da hora (ex. selo
 * "atrasado" do card do Kanban) mudar com a tela parada, sem esperar outro motivo pra redesenhar.
 * Ler `Date.now()` direto no render dava um valor congelado no último desenho. */
export function useAgora(intervaloMs = 60_000): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(id);
  }, [intervaloMs]);
  return agora;
}
