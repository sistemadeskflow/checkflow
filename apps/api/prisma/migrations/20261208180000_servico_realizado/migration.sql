-- AlterTable
ALTER TABLE "sectors" ADD COLUMN     "marcaServicos" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "servicos_realizados" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "servicoId" TEXT NOT NULL,
    "servicoNome" TEXT NOT NULL,
    "feitoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "feitoPorId" TEXT,
    "feitoPorNome" TEXT NOT NULL,
    "observacao" TEXT,

    CONSTRAINT "servicos_realizados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "servicos_realizados_checklistId_servicoId_key" ON "servicos_realizados"("checklistId", "servicoId");

-- AddForeignKey
ALTER TABLE "servicos_realizados" ADD CONSTRAINT "servicos_realizados_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicos_realizados" ADD CONSTRAINT "servicos_realizados_feitoPorId_fkey" FOREIGN KEY ("feitoPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Recepção e Pré-impressão marcam os serviços realizados
UPDATE "sectors" SET "marcaServicos" = true
WHERE lower("name") LIKE 'recep%' OR lower("name") LIKE 'pr%impress%';
