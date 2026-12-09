-- Aprovação do cliente: registro com hora, meio, quem aprovou e versão (substitui a ficha impressa)
CREATE TYPE "ResultadoAprovacao" AS ENUM ('APROVADO', 'APROVADO_RESSALVA', 'REPROVADO');
CREATE TYPE "MeioAprovacao" AS ENUM ('INSITE', 'PROVA_COR', 'PROVA_MONTADA', 'PROTOTIPO', 'EMAIL', 'WHATSAPP', 'TELEFONE', 'PESSOALMENTE', 'OUTRO');

CREATE TABLE "aprovacoes_cliente" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "resultado" "ResultadoAprovacao" NOT NULL,
    "meio" "MeioAprovacao" NOT NULL,
    "aprovadoEm" TIMESTAMP(3) NOT NULL,
    "aprovadorNome" TEXT NOT NULL,
    "aprovadorContatoId" TEXT,
    "revisao" INTEGER NOT NULL DEFAULT 0,
    "observacao" TEXT,
    "registradoPorId" TEXT NOT NULL,
    "registradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desfeitaEm" TIMESTAMP(3),
    "desfeitaPorNome" TEXT,
    "motivoDesfeita" TEXT,

    CONSTRAINT "aprovacoes_cliente_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "aprovacoes_cliente_checklistId_idx" ON "aprovacoes_cliente"("checklistId");

ALTER TABLE "aprovacoes_cliente" ADD CONSTRAINT "aprovacoes_cliente_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "aprovacoes_cliente" ADD CONSTRAINT "aprovacoes_cliente_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "imagens_checklist" ADD COLUMN "aprovacaoId" TEXT;
ALTER TABLE "imagens_checklist" ADD CONSTRAINT "imagens_checklist_aprovacaoId_fkey" FOREIGN KEY ("aprovacaoId") REFERENCES "aprovacoes_cliente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
