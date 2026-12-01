ALTER TYPE "public"."nature_piece_employe" ADD VALUE 'reglement_interieur';--> statement-breakpoint
ALTER TYPE "public"."nature_piece_employe" ADD VALUE 'carte_consulaire';--> statement-breakpoint
ALTER TYPE "public"."nature_piece_employe" ADD VALUE 'certificat_residence';--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "telephone_professionnel" text;