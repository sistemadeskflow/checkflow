-- Pendência separada em arquivo (cliente) e estrutura (PCP/Comercial)
CREATE TYPE "PartePendencia" AS ENUM ('GERAL', 'ARQUIVO', 'ESTRUTURA');

ALTER TABLE "pendencias" ADD COLUMN "parte" "PartePendencia" NOT NULL DEFAULT 'GERAL';
