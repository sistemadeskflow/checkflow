-- Nova categoria do Banco Mestre: o que a OP pede (prova, prova montada, InSite...).
-- Fica sozinha nesta migração: o valor novo do enum só pode ser usado depois de confirmado.
ALTER TYPE "MasterDataCategory" ADD VALUE IF NOT EXISTS 'SERVICO';