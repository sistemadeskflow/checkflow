-- AlterTable
ALTER TABLE "sectors" ADD COLUMN     "gerenciaArquivos" BOOLEAN NOT NULL DEFAULT false;

-- Recepção e Pré-impressão mexem nos arquivos da pasta da revisão
UPDATE "sectors" SET "gerenciaArquivos" = true
WHERE lower("name") LIKE 'recep%' OR lower("name") LIKE 'pr%impress%';
