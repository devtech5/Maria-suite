ALTER TABLE "bulletins_paie" DROP CONSTRAINT "bulletins_paie_salarie_unique";--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "annule_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "annule_par_user_id" uuid;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "motif_annulation" text;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "annulation_ecriture" text;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "annulation_paiement_ecriture" text;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "remplace_id" uuid;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "ecriture" text;--> statement-breakpoint
CREATE UNIQUE INDEX "bulletins_paie_salarie_unique" ON "bulletins_paie" USING btree ("periode_id","employe_id") WHERE "bulletins_paie"."annule_le" IS NULL;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD CONSTRAINT "bulletins_paie_annulation" CHECK ("bulletins_paie"."annule_le" IS NULL OR ("bulletins_paie"."numero" IS NOT NULL AND "bulletins_paie"."annulation_ecriture" IS NOT NULL AND "bulletins_paie"."motif_annulation" IS NOT NULL));