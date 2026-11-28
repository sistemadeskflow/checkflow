-- Alterações do cliente (REV1, REV2...) + alerta do quadro
-- CreateEnum
CREATE TYPE "StatusAlteracao" AS ENUM ('RECEBIDA', 'EM_EXECUCAO', 'CONCLUIDA', 'CANCELADA', 'SUBSTITUIDA');

-- CreateEnum
CREATE TYPE "CanalAlteracao" AS ENUM ('EMAIL', 'WHATSAPP', 'LINK', 'PESSOALMENTE', 'OUTRO');

-- AlterTable
ALTER TABLE "app_settings" ADD COLUMN     "alertaAlteracaoHoras" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "imagens_checklist" ADD COLUMN     "alteracaoId" TEXT;

-- CreateTable
CREATE TABLE "alteracoes_op" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "recebidaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canal" "CanalAlteracao" NOT NULL DEFAULT 'EMAIL',
    "enderecoRede" TEXT NOT NULL DEFAULT '',
    "observacao" TEXT,
    "status" "StatusAlteracao" NOT NULL DEFAULT 'RECEBIDA',
    "registradaPorId" TEXT NOT NULL,
    "responsavelId" TEXT,
    "assumidaEm" TIMESTAMP(3),
    "concluidaPorId" TEXT,
    "concluidaEm" TIMESTAMP(3),
    "resultado" TEXT,
    "motivoEncerramento" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadaEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alteracoes_op_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_alteracao" (
    "id" TEXT NOT NULL,
    "alteracaoId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "paginas" TEXT NOT NULL DEFAULT '',
    "descricao" TEXT NOT NULL,
    "feito" BOOLEAN NOT NULL DEFAULT false,
    "nota" TEXT,

    CONSTRAINT "itens_alteracao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alteracoes_op_status_idx" ON "alteracoes_op"("status");

-- CreateIndex
CREATE UNIQUE INDEX "alteracoes_op_checklistId_numero_key" ON "alteracoes_op"("checklistId", "numero");

-- CreateIndex
CREATE INDEX "itens_alteracao_alteracaoId_idx" ON "itens_alteracao"("alteracaoId");

-- AddForeignKey
ALTER TABLE "imagens_checklist" ADD CONSTRAINT "imagens_checklist_alteracaoId_fkey" FOREIGN KEY ("alteracaoId") REFERENCES "alteracoes_op"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alteracoes_op" ADD CONSTRAINT "alteracoes_op_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alteracoes_op" ADD CONSTRAINT "alteracoes_op_registradaPorId_fkey" FOREIGN KEY ("registradaPorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alteracoes_op" ADD CONSTRAINT "alteracoes_op_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alteracoes_op" ADD CONSTRAINT "alteracoes_op_concluidaPorId_fkey" FOREIGN KEY ("concluidaPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_alteracao" ADD CONSTRAINT "itens_alteracao_alteracaoId_fkey" FOREIGN KEY ("alteracaoId") REFERENCES "alteracoes_op"("id") ON DELETE CASCADE ON UPDATE CASCADE;

