-- Setores que falam com o cliente: só neles aparece "Marcar como avisado" (Configurações › Setores).
ALTER TABLE "sectors" ADD COLUMN "avisaCliente" BOOLEAN NOT NULL DEFAULT false;

UPDATE "sectors" SET "avisaCliente" = true
WHERE lower("name") LIKE 'recep%' OR lower("name") LIKE 'pr%impress%';
