-- Orçado lido do JDF do Metrics
ALTER TABLE "checklists" ADD COLUMN "orcadoJdf" JSONB,
ADD COLUMN "orcadoLidoEm" TIMESTAMP(3);
