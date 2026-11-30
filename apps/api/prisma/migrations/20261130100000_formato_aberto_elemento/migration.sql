-- Formato aberto por elemento da ficha (null = herda o da ficha)
ALTER TABLE "elementos_ficha" ADD COLUMN "abertoLarguraMm" DOUBLE PRECISION,
ADD COLUMN "abertoAlturaMm" DOUBLE PRECISION;
