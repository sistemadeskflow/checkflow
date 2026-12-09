-- CreateTable
CREATE TABLE "recados_pendencia" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "pendenciaId" TEXT NOT NULL,
    "setorDeId" TEXT,
    "setorParaId" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "autorId" TEXT,
    "autorNome" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cienteEm" TIMESTAMP(3),
    "cienteNome" TEXT,
    "resposta" TEXT,

    CONSTRAINT "recados_pendencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recados_pendencia_pendenciaId_cienteEm_idx" ON "recados_pendencia"("pendenciaId", "cienteEm");

-- CreateIndex
CREATE INDEX "recados_pendencia_checklistId_idx" ON "recados_pendencia"("checklistId");

-- AddForeignKey
ALTER TABLE "recados_pendencia" ADD CONSTRAINT "recados_pendencia_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recados_pendencia" ADD CONSTRAINT "recados_pendencia_pendenciaId_fkey" FOREIGN KEY ("pendenciaId") REFERENCES "pendencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recados_pendencia" ADD CONSTRAINT "recados_pendencia_setorDeId_fkey" FOREIGN KEY ("setorDeId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recados_pendencia" ADD CONSTRAINT "recados_pendencia_setorParaId_fkey" FOREIGN KEY ("setorParaId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recados_pendencia" ADD CONSTRAINT "recados_pendencia_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

