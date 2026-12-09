-- Aviso ao cliente na pendência: barra laranja/vermelha "avisar o cliente", verde "cliente avisado"
CREATE TYPE "CanalAviso" AS ENUM ('EMAIL', 'TELEFONE', 'WHATSAPP', 'PESSOALMENTE', 'OUTRO');

ALTER TABLE "pendencias" ADD COLUMN "avisarClienteDesde" TIMESTAMP(3),
ADD COLUMN "clienteAvisadoEm" TIMESTAMP(3),
ADD COLUMN "clienteAvisadoPor" TEXT,
ADD COLUMN "clienteAvisadoCanal" "CanalAviso",
ADD COLUMN "clienteAvisadoObs" TEXT;

-- pendências em aberto com problema (não a conferência simples com o orçamento) já nascem "avisar"
UPDATE "pendencias"
SET "avisarClienteDesde" = "atualizadaEm"
WHERE "status" IN ('ABERTA', 'EM_REVISAO', 'AGUARDANDO_ARQUIVO')
  AND "motivo" <> 'Checklist concluído — conferir com o orçamento no ERP';
