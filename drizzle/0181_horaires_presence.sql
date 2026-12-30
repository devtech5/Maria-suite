CREATE TABLE "horaires_presence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"des" date NOT NULL,
	"heure_arrivee" text NOT NULL,
	"heure_depart" text NOT NULL,
	"pause_debut" text,
	"pause_fin" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "horaires_presence_des" UNIQUE("organization_id","des"),
	CONSTRAINT "horaires_presence_heures" CHECK ("horaires_presence"."heure_arrivee" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "horaires_presence"."heure_depart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "horaires_presence"."heure_depart" > "horaires_presence"."heure_arrivee"),
	CONSTRAINT "horaires_presence_pause" CHECK (("horaires_presence"."pause_debut" IS NULL AND "horaires_presence"."pause_fin" IS NULL) OR ("horaires_presence"."pause_debut" IS NOT NULL AND "horaires_presence"."pause_fin" IS NOT NULL AND "horaires_presence"."pause_debut" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "horaires_presence"."pause_fin" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "horaires_presence"."pause_debut" > "horaires_presence"."heure_arrivee" AND "horaires_presence"."pause_fin" > "horaires_presence"."pause_debut" AND "horaires_presence"."pause_fin" < "horaires_presence"."heure_depart"))
);
--> statement-breakpoint
ALTER TABLE "horaires_presence" ADD CONSTRAINT "horaires_presence_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horaires_presence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Règlement intérieur de MARIA GROUP SARL, articles 5 et 6 : 8 h 30 à 12 h 30
-- et 13 h 30 à 17 h, du lundi au vendredi, à partir de janvier 2027. Les
-- journées d'avant gardent leurs horaires ; la référence de paie reste 40 h.
INSERT INTO "horaires_presence" ("organization_id", "des", "heure_arrivee", "heure_depart", "pause_debut", "pause_fin")
SELECT "id", '2027-01-01', '08:30', '17:00', '12:30', '13:30' FROM "organizations" WHERE "slug" = 'maria-group'
ON CONFLICT ("organization_id", "des") DO NOTHING;
