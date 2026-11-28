-- Recepção (OP + cliente + endereço de rede), fila com operador responsável, clientes/contatos,
-- modelos de mensagem e SMTP (do Deskflow), e itens de checklist no formato do Deskflow
-- (Sim/Não, Texto, OK/Problema/N-A). Converte os dados existentes SEM apagar nada:
-- - o texto livre do cliente vira cadastro de cliente;
-- - itens TEXTO/NUMERO/SELECAO/CONFERENCIA viram TEXT (valores e orçado preservados).

-- CreateEnum
CREATE TYPE "MessageTemplateTrigger" AS ENUM ('PROBLEMA', 'SITUACAO');

-- Tipos de item: STATUS/BOOLEAN mantêm; o resto vira TEXT
BEGIN;
CREATE TYPE "TipoItem_new" AS ENUM ('BOOLEAN', 'TEXT', 'STATUS');
ALTER TABLE "modelo_itens" ALTER COLUMN "tipo" DROP DEFAULT;
ALTER TABLE "modelo_itens" ALTER COLUMN "tipo" TYPE "TipoItem_new" USING (
  CASE "tipo"::text WHEN 'BOOLEAN' THEN 'BOOLEAN' WHEN 'STATUS' THEN 'STATUS' ELSE 'TEXT' END
)::"TipoItem_new";
ALTER TYPE "TipoItem" RENAME TO "TipoItem_old";
ALTER TYPE "TipoItem_new" RENAME TO "TipoItem";
DROP TYPE "TipoItem_old";
ALTER TABLE "modelo_itens" ALTER COLUMN "tipo" SET DEFAULT 'STATUS';
COMMIT;

-- Clientes
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cnpjCpf" TEXT,
    "address" TEXT,
    "observacoes" TEXT,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "clients_name_key" ON "clients"("name");

CREATE TABLE "client_contacts" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "client_contacts_clientId_idx" ON "client_contacts"("clientId");
ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Checklist: cliente texto → cadastro de cliente
INSERT INTO "clients" ("id", "name")
SELECT gen_random_uuid()::text, nome
FROM (SELECT DISTINCT COALESCE(NULLIF(TRIM("cliente"), ''), 'Sem cliente') AS nome FROM "checklists") c;

ALTER TABLE "checklists"
ADD COLUMN "clientId" TEXT,
ADD COLUMN "enderecoRede" TEXT NOT NULL DEFAULT '',
ADD COLUMN "lastNotifiedAt" TIMESTAMP(3),
ADD COLUMN "lastNotifiedChannel" TEXT;

UPDATE "checklists" ck SET "clientId" = cl."id"
FROM "clients" cl
WHERE cl."name" = COALESCE(NULLIF(TRIM(ck."cliente"), ''), 'Sem cliente');

ALTER TABLE "checklists" ALTER COLUMN "clientId" SET NOT NULL;
ALTER TABLE "checklists" DROP COLUMN "cliente";
ALTER TABLE "checklists" ADD CONSTRAINT "checklists_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Itens: campos dos tipos removidos
ALTER TABLE "modelo_itens" DROP COLUMN "geraPendencia",
DROP COLUMN "obrigatorio",
DROP COLUMN "opcoes",
DROP COLUMN "tolerancia";

-- Rodada: operador que assumiu na fila
ALTER TABLE "rodadas" ADD COLUMN "assumidaEm" TIMESTAMP(3),
ADD COLUMN "responsavelId" TEXT;
ALTER TABLE "rodadas" ADD CONSTRAINT "rodadas_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Modelos de mensagem e SMTP
CREATE TABLE "message_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "trigger" "MessageTemplateTrigger",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_templates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "message_templates_trigger_key" ON "message_templates"("trigger");

CREATE TABLE "app_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT false,
    "smtpUser" TEXT,
    "smtpPass" TEXT,
    "smtpFrom" TEXT,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);
