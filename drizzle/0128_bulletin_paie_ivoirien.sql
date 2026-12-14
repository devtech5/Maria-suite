-- Bulletin de paie ivoirien (modèle MARIA GROUP, novembre 2026) : parts
-- fiscales et RICF, CMU salarié et employeur, taxes de l'employeur
-- (contribution, apprentissage, formation continue), numéro d'employeur
-- CNPS de l'entreprise. Les bulletins déjà émis n'en portaient pas : zéro,
-- et leur impôt brut est leur impôt.
ALTER TABLE "organizations" ADD COLUMN "numero_employeur_social" text;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "parts_fiscales" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "impot_brut" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "ricf" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "cmu_salarie" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "cmu_patronal" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "contribution_employeur" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "taxe_apprentissage" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "formation_continue" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE "bulletins_paie" SET "impot_brut" = "impot";
