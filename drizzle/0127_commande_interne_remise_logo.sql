-- Bon de commande interne : remise sur l'ensemble du bon, en pourcentage
-- (points de base) ou en francs. Les remises de ligne vivent dans le JSON
-- des lignes : aucune colonne pour elles.
--
-- Logo : le dépôt passe de 240 à 600 pixels de haut (data URL de 512 Ko au
-- plus). Le logo déposé jusqu'ici, réduit à 240 pixels, sortait flou à
-- l'impression : il est retiré, et les documents reprennent le logo
-- vectoriel de la marque, identique et net à toute taille. Un nouveau dépôt
-- le remplace à nouveau.
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_logo_taille";--> statement-breakpoint
ALTER TABLE "bons_commande_interne" ADD COLUMN "remise_mode" text;--> statement-breakpoint
ALTER TABLE "bons_commande_interne" ADD COLUMN "remise_valeur" bigint;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_logo_taille" CHECK ("organizations"."logo" IS NULL OR (length("organizations"."logo") <= 524288 AND "organizations"."logo" LIKE 'data:image/%'));--> statement-breakpoint
ALTER TABLE "bons_commande_interne" ADD CONSTRAINT "bons_commande_interne_remise" CHECK (("bons_commande_interne"."remise_mode" IS NULL AND "bons_commande_interne"."remise_valeur" IS NULL) OR ("bons_commande_interne"."remise_mode" = 'montant' AND "bons_commande_interne"."remise_valeur" > 0) OR ("bons_commande_interne"."remise_mode" = 'pourcentage' AND "bons_commande_interne"."remise_valeur" > 0 AND "bons_commande_interne"."remise_valeur" <= 10000));--> statement-breakpoint
UPDATE "organizations" SET "logo" = NULL, "updated_at" = now() WHERE "logo" IS NOT NULL;
