-- Quem pode registrar a aprovação do cliente: setores marcados (Configurações › Setores).
ALTER TABLE "sectors" ADD COLUMN "registraAprovacao" BOOLEAN NOT NULL DEFAULT false;

-- começa com Recepção e Pré-impressão (quem fala com o cliente / recebe o arquivo)
UPDATE "sectors" SET "registraAprovacao" = true
WHERE lower("name") LIKE 'recep%' OR lower("name") LIKE 'pr%-impress%' OR lower("name") LIKE 'pr%impress%';
