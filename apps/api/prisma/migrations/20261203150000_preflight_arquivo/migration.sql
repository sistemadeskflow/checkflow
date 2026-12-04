-- Box "Preflight do arquivo": erros/avisos importados do PitStop e do Preflight+ (Prinergy)
ALTER TABLE "checklists" ADD COLUMN "preflightArquivo" JSONB,
ADD COLUMN "preflightLidoEm" TIMESTAMP(3);
