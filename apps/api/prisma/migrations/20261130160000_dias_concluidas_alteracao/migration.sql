-- Quadro de alterações: por quantos dias as concluídas continuam visíveis
ALTER TABLE "app_settings" ADD COLUMN "diasConcluidasAlteracao" INTEGER NOT NULL DEFAULT 7;
