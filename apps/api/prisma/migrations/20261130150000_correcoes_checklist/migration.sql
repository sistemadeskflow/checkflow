-- Histórico de correções do checklist (valores de antes e depois)
CREATE TABLE "correcoes_checklist" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "rodadaNumero" INTEGER NOT NULL,
    "autorId" TEXT,
    "autorNome" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mudancas" JSONB NOT NULL,
    "fichaAntes" JSONB,
    "respostasAntes" JSONB NOT NULL,
    CONSTRAINT "correcoes_checklist_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "correcoes_checklist_checklistId_criadaEm_idx" ON "correcoes_checklist"("checklistId", "criadaEm");

ALTER TABLE "correcoes_checklist" ADD CONSTRAINT "correcoes_checklist_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
