-- O que realizar na OP (escolhido na recepção)
ALTER TABLE "checklists" ADD COLUMN "servicosIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Opções iniciais (editáveis no Banco Mestre)
INSERT INTO "master_data_items" ("id", "category", "name")
SELECT gen_random_uuid()::text, 'SERVICO'::"MasterDataCategory", v.name
FROM (VALUES
  ('Prova'),
  ('Prova Epson'),
  ('Prova dupla'),
  ('Prova montada'),
  ('Prova solta'),
  ('Prova no papel da OP'),
  ('Aprovação virtual (InSite)')
) AS v(name)
ON CONFLICT ("category", "name") DO NOTHING;