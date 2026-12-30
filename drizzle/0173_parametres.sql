ALTER TABLE "organizations" ADD COLUMN "parametres" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "textes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "mention_pied" text;--> statement-breakpoint
ALTER TABLE "evaluations_collaborateurs" ADD COLUMN "part_taches" integer DEFAULT 70 NOT NULL;--> statement-breakpoint
ALTER TABLE "evaluations_collaborateurs" ADD COLUMN "credit_retard" integer DEFAULT 75 NOT NULL;