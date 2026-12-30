CREATE TABLE "notes_service" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"statut" text DEFAULT 'a_valider' NOT NULL,
	"du" date NOT NULL,
	"au" date NOT NULL,
	"libelle" text NOT NULL,
	"objet" text NOT NULL,
	"corps" text NOT NULL,
	"prepare_par_user_id" uuid NOT NULL,
	"publiee_par_user_id" uuid,
	"publiee_le" timestamp with time zone,
	"annulee_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "notes_service_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "notes_service_dates" CHECK ("notes_service"."au" >= "notes_service"."du"),
	CONSTRAINT "notes_service_statut" CHECK ("notes_service"."statut" in ('a_valider', 'publiee', 'annulee')),
	CONSTRAINT "notes_service_publiee" CHECK ("notes_service"."statut" = 'a_valider' or ("notes_service"."numero" is not null and "notes_service"."publiee_le" is not null)),
	CONSTRAINT "notes_service_annulee" CHECK ("notes_service"."statut" <> 'annulee' or "notes_service"."motif_annulation" is not null)
);
--> statement-breakpoint
ALTER TABLE "jours_feries" ADD COLUMN "note_id" uuid;--> statement-breakpoint
ALTER TABLE "notes_service" ADD CONSTRAINT "notes_service_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_service_periode" ON "notes_service" USING btree ("organization_id","du");--> statement-breakpoint
ALTER TABLE "jours_feries" ADD CONSTRAINT "jours_feries_note_id_notes_service_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes_service"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes_service" ENABLE ROW LEVEL SECURITY;