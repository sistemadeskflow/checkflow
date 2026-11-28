-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'GESTOR', 'USUARIO');

-- CreateEnum
CREATE TYPE "NivelAcessoSetor" AS ENUM ('VISUALIZAR', 'EXECUTAR');

-- CreateEnum
CREATE TYPE "TipoItem" AS ENUM ('BOOLEAN', 'TEXTO', 'NUMERO', 'STATUS', 'SELECAO', 'CONFERENCIA');

-- CreateEnum
CREATE TYPE "StatusChecklist" AS ENUM ('EM_PREENCHIMENTO', 'COM_PENDENCIA', 'APROVADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "StatusPendencia" AS ENUM ('ABERTA', 'EM_REVISAO', 'AGUARDANDO_ARQUIVO', 'RESOLVIDA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "EfeitoAcao" AS ENUM ('ENCAMINHAR', 'REABRIR_CHECKLIST', 'AGUARDAR_ARQUIVO', 'ALTERAR_ORCAMENTO', 'ACEITAR_DIVERGENCIA', 'RESOLVER', 'CANCELAR');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USUARIO',
    "jobTitle" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sectorId" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sectors" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sectors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acessos_setor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "nivel" "NivelAcessoSetor" NOT NULL,

    CONSTRAINT "acessos_setor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checklistId" TEXT,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "entitySnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelos" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "setorPreenchimentoId" TEXT NOT NULL,
    "setorPendenciaId" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modelos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelo_versoes" (
    "id" TEXT NOT NULL,
    "modeloId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modelo_versoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modelo_itens" (
    "id" TEXT NOT NULL,
    "versaoId" TEXT NOT NULL,
    "secao" TEXT,
    "icone" TEXT,
    "rotulo" TEXT NOT NULL,
    "tipo" "TipoItem" NOT NULL DEFAULT 'STATUS',
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "obrigatorio" BOOLEAN NOT NULL DEFAULT true,
    "opcoes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "geraPendencia" BOOLEAN NOT NULL DEFAULT true,
    "tolerancia" DOUBLE PRECISION,

    CONSTRAINT "modelo_itens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checklists" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "versaoId" TEXT NOT NULL,
    "referencia" TEXT NOT NULL,
    "cliente" TEXT,
    "descricao" TEXT,
    "orcamentoNumero" TEXT,
    "orcamentoValor" DECIMAL(12,2),
    "status" "StatusChecklist" NOT NULL DEFAULT 'EM_PREENCHIMENTO',
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "valores_orcados" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "valor" TEXT NOT NULL,

    CONSTRAINT "valores_orcados_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rodadas" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "setorId" TEXT NOT NULL,
    "motivo" TEXT,
    "iniciadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluidaEm" TIMESTAMP(3),
    "concluidaPorId" TEXT,

    CONSTRAINT "rodadas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "respostas" (
    "id" TEXT NOT NULL,
    "rodadaId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "valor" TEXT NOT NULL DEFAULT '',
    "valorOrcado" TEXT,
    "problema" BOOLEAN NOT NULL DEFAULT false,
    "aceito" BOOLEAN NOT NULL DEFAULT false,
    "observacao" TEXT,

    CONSTRAINT "respostas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pendencias" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "rodadaOrigemId" TEXT NOT NULL,
    "setorAtualId" TEXT NOT NULL,
    "status" "StatusPendencia" NOT NULL DEFAULT 'ABERTA',
    "motivo" TEXT NOT NULL,
    "abertaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadaEm" TIMESTAMP(3) NOT NULL,
    "encerradaEm" TIMESTAMP(3),

    CONSTRAINT "pendencias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acoes_fluxo" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "setorOrigemId" TEXT NOT NULL,
    "statusOrigem" "StatusPendencia"[],
    "setorDestinoId" TEXT,
    "efeito" "EfeitoAcao" NOT NULL,
    "exigeComentario" BOOLEAN NOT NULL DEFAULT false,
    "campos" JSONB NOT NULL DEFAULT '[]',
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "cor" TEXT,

    CONSTRAINT "acoes_fluxo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tramitacoes" (
    "id" TEXT NOT NULL,
    "pendenciaId" TEXT NOT NULL,
    "acaoId" TEXT,
    "descricao" TEXT NOT NULL,
    "autorId" TEXT,
    "autorNome" TEXT NOT NULL,
    "setorDeId" TEXT,
    "setorParaId" TEXT,
    "statusDe" "StatusPendencia",
    "statusPara" "StatusPendencia" NOT NULL,
    "comentario" TEXT,
    "dados" JSONB,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tramitacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sectors_name_key" ON "sectors"("name");

-- CreateIndex
CREATE UNIQUE INDEX "acessos_setor_userId_sectorId_key" ON "acessos_setor"("userId", "sectorId");

-- CreateIndex
CREATE INDEX "notifications_userId_read_idx" ON "notifications"("userId", "read");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "modelos_nome_key" ON "modelos"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "modelo_versoes_modeloId_numero_key" ON "modelo_versoes"("modeloId", "numero");

-- CreateIndex
CREATE INDEX "modelo_itens_versaoId_idx" ON "modelo_itens"("versaoId");

-- CreateIndex
CREATE UNIQUE INDEX "checklists_numero_key" ON "checklists"("numero");

-- CreateIndex
CREATE INDEX "checklists_status_idx" ON "checklists"("status");

-- CreateIndex
CREATE INDEX "checklists_referencia_idx" ON "checklists"("referencia");

-- CreateIndex
CREATE UNIQUE INDEX "valores_orcados_checklistId_itemId_key" ON "valores_orcados"("checklistId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "rodadas_checklistId_numero_key" ON "rodadas"("checklistId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "respostas_rodadaId_itemId_key" ON "respostas"("rodadaId", "itemId");

-- CreateIndex
CREATE INDEX "pendencias_setorAtualId_status_idx" ON "pendencias"("setorAtualId", "status");

-- CreateIndex
CREATE INDEX "pendencias_checklistId_idx" ON "pendencias"("checklistId");

-- CreateIndex
CREATE INDEX "acoes_fluxo_setorOrigemId_idx" ON "acoes_fluxo"("setorOrigemId");

-- CreateIndex
CREATE INDEX "tramitacoes_pendenciaId_idx" ON "tramitacoes"("pendenciaId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos_setor" ADD CONSTRAINT "acessos_setor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acessos_setor" ADD CONSTRAINT "acessos_setor_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "sectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_setorPreenchimentoId_fkey" FOREIGN KEY ("setorPreenchimentoId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelos" ADD CONSTRAINT "modelos_setorPendenciaId_fkey" FOREIGN KEY ("setorPendenciaId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelo_versoes" ADD CONSTRAINT "modelo_versoes_modeloId_fkey" FOREIGN KEY ("modeloId") REFERENCES "modelos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modelo_itens" ADD CONSTRAINT "modelo_itens_versaoId_fkey" FOREIGN KEY ("versaoId") REFERENCES "modelo_versoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_versaoId_fkey" FOREIGN KEY ("versaoId") REFERENCES "modelo_versoes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "valores_orcados" ADD CONSTRAINT "valores_orcados_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "valores_orcados" ADD CONSTRAINT "valores_orcados_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "modelo_itens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rodadas" ADD CONSTRAINT "rodadas_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rodadas" ADD CONSTRAINT "rodadas_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rodadas" ADD CONSTRAINT "rodadas_concluidaPorId_fkey" FOREIGN KEY ("concluidaPorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respostas" ADD CONSTRAINT "respostas_rodadaId_fkey" FOREIGN KEY ("rodadaId") REFERENCES "rodadas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "respostas" ADD CONSTRAINT "respostas_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "modelo_itens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pendencias" ADD CONSTRAINT "pendencias_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pendencias" ADD CONSTRAINT "pendencias_rodadaOrigemId_fkey" FOREIGN KEY ("rodadaOrigemId") REFERENCES "rodadas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pendencias" ADD CONSTRAINT "pendencias_setorAtualId_fkey" FOREIGN KEY ("setorAtualId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acoes_fluxo" ADD CONSTRAINT "acoes_fluxo_setorOrigemId_fkey" FOREIGN KEY ("setorOrigemId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acoes_fluxo" ADD CONSTRAINT "acoes_fluxo_setorDestinoId_fkey" FOREIGN KEY ("setorDestinoId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramitacoes" ADD CONSTRAINT "tramitacoes_pendenciaId_fkey" FOREIGN KEY ("pendenciaId") REFERENCES "pendencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramitacoes" ADD CONSTRAINT "tramitacoes_acaoId_fkey" FOREIGN KEY ("acaoId") REFERENCES "acoes_fluxo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramitacoes" ADD CONSTRAINT "tramitacoes_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramitacoes" ADD CONSTRAINT "tramitacoes_setorDeId_fkey" FOREIGN KEY ("setorDeId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramitacoes" ADD CONSTRAINT "tramitacoes_setorParaId_fkey" FOREIGN KEY ("setorParaId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
