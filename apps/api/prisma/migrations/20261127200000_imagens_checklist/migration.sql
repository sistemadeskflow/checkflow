-- Prints colados na OP (verniz, hot stamping…) para os outros setores verem.
CREATE TABLE "imagens_checklist" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "elemento" TEXT,
    "legenda" TEXT NOT NULL DEFAULT '',
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "dados" BYTEA NOT NULL,
    "enviadaPorId" TEXT NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imagens_checklist_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "imagens_checklist_checklistId_idx" ON "imagens_checklist"("checklistId");

ALTER TABLE "imagens_checklist" ADD CONSTRAINT "imagens_checklist_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "imagens_checklist" ADD CONSTRAINT "imagens_checklist_enviadaPorId_fkey" FOREIGN KEY ("enviadaPorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
