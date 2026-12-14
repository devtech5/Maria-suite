-- Bulletin modifiable : lignes libres (primes, indemnités, retenues nommées)
-- et parts fiscales saisies sur le bulletin. Rien n'est réécrit : un
-- bulletin sans lignes garde ses trois sommes.
ALTER TABLE "bulletins_paie" ADD COLUMN "parts_fiscales_saisies" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "lignes" jsonb;