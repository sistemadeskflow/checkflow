-- Divergências orçado (JDF) × ficha na conclusão da rodada: viram problema de estrutura
ALTER TABLE "rodadas" ADD COLUMN "divergenciasOrcado" TEXT[] DEFAULT ARRAY[]::TEXT[];
