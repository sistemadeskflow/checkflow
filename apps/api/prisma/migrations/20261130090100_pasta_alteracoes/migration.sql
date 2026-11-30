-- Pasta das alteracoes do cliente ({op}, {rev}); vazio = pasta da OP + REVn
ALTER TABLE "app_settings" ADD COLUMN "pastaAlteracoes" TEXT;
