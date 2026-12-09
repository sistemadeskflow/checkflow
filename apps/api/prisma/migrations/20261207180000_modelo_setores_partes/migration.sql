-- Pendência separada: setor padrão da parte do arquivo e da estrutura no modelo
ALTER TABLE "modelos" ADD COLUMN "setorArquivoId" TEXT,
ADD COLUMN "setorEstruturaId" TEXT;

ALTER TABLE "modelos" ADD CONSTRAINT "modelos_setorArquivoId_fkey" FOREIGN KEY ("setorArquivoId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_setorEstruturaId_fkey" FOREIGN KEY ("setorEstruturaId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
