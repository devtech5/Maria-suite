ALTER TABLE "avances_tresorerie" ADD COLUMN "annule_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "avances_tresorerie" ADD COLUMN "annule_par_user_id" uuid;--> statement-breakpoint
ALTER TABLE "avances_tresorerie" ADD COLUMN "motif_annulation" text;--> statement-breakpoint
ALTER TABLE "avances_tresorerie" ADD COLUMN "annulation_ecriture" text;--> statement-breakpoint
ALTER TABLE "avances_tresorerie" ADD CONSTRAINT "avances_tresorerie_annulation" CHECK ("avances_tresorerie"."annule_le" IS NULL OR ("avances_tresorerie"."motif_annulation" IS NOT NULL AND "avances_tresorerie"."annulation_ecriture" IS NOT NULL));