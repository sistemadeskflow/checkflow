-- CreateEnum
CREATE TYPE "MasterDataCategory" AS ENUM ('COR', 'ENCADERNACAO', 'VERNIZ', 'RELEVO', 'FACA_ESPECIAL');

-- CreateEnum
CREATE TYPE "SimNao" AS ENUM ('SIM', 'NAO');

-- CreateEnum
CREATE TYPE "RelevoTipo" AS ENUM ('NENHUM', 'BAIXO', 'ALTO');

-- CreateEnum
CREATE TYPE "TipoElemento" AS ENUM ('CADERNO', 'FOLHA');

-- AlterTable
ALTER TABLE "rodadas" ADD COLUMN     "fichaSnapshot" JSONB;

-- CreateTable
CREATE TABLE "master_data_items" (
    "id" TEXT NOT NULL,
    "category" "MasterDataCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "colorHex" TEXT,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "master_data_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fichas_tecnicas" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "nomeDiretorio" TEXT,
    "formatoAbertoLarg" DOUBLE PRECISION,
    "formatoAbertoAlt" DOUBLE PRECISION,
    "formatoFechadoLarg" DOUBLE PRECISION,
    "formatoFechadoAlt" DOUBLE PRECISION,
    "tipoEncadernacaoId" TEXT,
    "paginasTotal" INTEGER,
    "tiragem" INTEGER,
    "sangriaMm" DOUBLE PRECISION,
    "capaComOrelha" "SimNao",
    "orelhaEsquerda" TEXT,
    "orelhaDireita" TEXT,
    "pantone" BOOLEAN NOT NULL DEFAULT false,
    "verniz" BOOLEAN NOT NULL DEFAULT false,
    "tipoVernizId" TEXT,
    "vernizLocal" TEXT,
    "hotStamping" BOOLEAN NOT NULL DEFAULT false,
    "hotStampingLocal" TEXT,
    "brilho" BOOLEAN NOT NULL DEFAULT false,
    "textura" TEXT,
    "relevo" "RelevoTipo" NOT NULL DEFAULT 'NENHUM',
    "tipoRelevoId" TEXT,
    "relevoLocal" TEXT,
    "facaEspecial" "SimNao",
    "tipoFacaEspecialId" TEXT,
    "qtdPecas" TEXT,
    "tamanhoAcabamento" TEXT,
    "modoInsite" BOOLEAN NOT NULL DEFAULT false,
    "modoProvaCor" BOOLEAN NOT NULL DEFAULT false,
    "modoProvaMontada" BOOLEAN NOT NULL DEFAULT false,
    "modoPrototipo" BOOLEAN NOT NULL DEFAULT false,
    "modoPPS" BOOLEAN NOT NULL DEFAULT false,
    "provasTubarao" BOOLEAN NOT NULL DEFAULT false,
    "ajusteArquivo" TEXT,
    "problemasArquivo" TEXT,
    "assinaturaCheckList" TEXT,
    "assinaturaFinalizado" TEXT,
    "assinaturaConferencia" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fichas_tecnicas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "elementos_ficha" (
    "id" TEXT NOT NULL,
    "fichaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoElemento" NOT NULL DEFAULT 'FOLHA',
    "order" INTEGER NOT NULL DEFAULT 0,
    "larguraMm" DOUBLE PRECISION,
    "alturaMm" DOUBLE PRECISION,
    "sangriaMm" DOUBLE PRECISION,
    "paginas" INTEGER,
    "coresFrenteIds" TEXT[],
    "coresVersoIds" TEXT[],
    "observacao" TEXT,

    CONSTRAINT "elementos_ficha_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "master_data_items_category_name_key" ON "master_data_items"("category", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fichas_tecnicas_checklistId_key" ON "fichas_tecnicas"("checklistId");

-- CreateIndex
CREATE INDEX "elementos_ficha_fichaId_idx" ON "elementos_ficha"("fichaId");

-- AddForeignKey
ALTER TABLE "fichas_tecnicas" ADD CONSTRAINT "fichas_tecnicas_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elementos_ficha" ADD CONSTRAINT "elementos_ficha_fichaId_fkey" FOREIGN KEY ("fichaId") REFERENCES "fichas_tecnicas"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Padrões do Banco Mestre (os mesmos do Deskflow), só se a categoria estiver vazia
INSERT INTO "master_data_items" ("id", "category", "name", "colorHex")
SELECT gen_random_uuid()::text, v.category::"MasterDataCategory", v.name, v.hex
FROM (VALUES
  ('ENCADERNACAO', 'Canoa (Grampo)', NULL::text),
  ('ENCADERNACAO', 'Lombada Quadrada (PUR)', NULL),
  ('ENCADERNACAO', 'Lombada Quadrada (Hotmelt)', NULL),
  ('ENCADERNACAO', 'Costurado', NULL),
  ('ENCADERNACAO', 'Capa Dura', NULL),
  ('ENCADERNACAO', 'Wire-o', NULL),
  ('ENCADERNACAO', 'Espiral', NULL),
  ('COR', 'Ciano', '#00AEEF'),
  ('COR', 'Magenta', '#EC008C'),
  ('COR', 'Amarelo', '#FFF200'),
  ('COR', 'Preto', '#231F20'),
  ('VERNIZ', 'Verniz UV Total', NULL),
  ('VERNIZ', 'Verniz UV Localizado', NULL),
  ('VERNIZ', 'Verniz Fosco', NULL),
  ('VERNIZ', 'Verniz Brilho', NULL),
  ('VERNIZ', 'Verniz Textura', NULL),
  ('RELEVO', 'Relevo Seco', NULL),
  ('RELEVO', 'Relevo com Hot Stamping', NULL),
  ('FACA_ESPECIAL', 'Faca Especial — Recorte', NULL),
  ('FACA_ESPECIAL', 'Faca Especial — Vinco', NULL)
) AS v(category, name, hex)
WHERE NOT EXISTS (SELECT 1 FROM "master_data_items" m WHERE m."category"::text = v.category)
ON CONFLICT ("category", "name") DO NOTHING;