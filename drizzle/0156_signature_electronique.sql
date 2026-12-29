CREATE TYPE "public"."mode_signature" AS ENUM('sequentiel', 'parallele');--> statement-breakpoint
ALTER TYPE "public"."statut_signature" ADD VALUE 'refusee';--> statement-breakpoint
CREATE TABLE "evenements_signature" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"demande_id" uuid NOT NULL,
	"signataire_id" uuid,
	"type" text NOT NULL,
	"acteur" text NOT NULL,
	"detail" text,
	"adresse_ip" text,
	"appareil" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "signatures_enregistrees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"signature" text NOT NULL,
	"paraphe" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "signatures_enregistrees_unique" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "zones_signature" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"demande_id" uuid NOT NULL,
	"signataire_id" uuid NOT NULL,
	"type" text NOT NULL,
	"page" integer NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"largeur" integer NOT NULL,
	"hauteur" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "zones_signature_type" CHECK ("zones_signature"."type" IN ('signature', 'paraphe', 'date', 'nom', 'mention')),
	CONSTRAINT "zones_signature_dans_la_page" CHECK ("zones_signature"."page" >= 1 AND "zones_signature"."x" >= 0 AND "zones_signature"."y" >= 0 AND "zones_signature"."largeur" > 0 AND "zones_signature"."hauteur" > 0
          AND "zones_signature"."x" + "zones_signature"."largeur" <= 10000 AND "zones_signature"."y" + "zones_signature"."hauteur" <= 10000)
);
--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "mode" "mode_signature" DEFAULT 'sequentiel' NOT NULL;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "message" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "relance_jours" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "envoyee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "motif_annulation" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "chemin_original" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "empreinte_original" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "pages" integer;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "chemin_final" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "empreinte_final" text;--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD COLUMN "archive_numero" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "fonction" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "invite_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "consulte_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "relance_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "refuse_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "motif_refus" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "signature_mode" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "signature" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "paraphe" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "reponses" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "appareil" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "lien_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "code_chiffre" text;--> statement-breakpoint
ALTER TABLE "signataires" ADD COLUMN "code_echecs" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "evenements_signature" ADD CONSTRAINT "evenements_signature_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenements_signature" ADD CONSTRAINT "evenements_signature_demande_id_demandes_signature_id_fk" FOREIGN KEY ("demande_id") REFERENCES "public"."demandes_signature"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenements_signature" ADD CONSTRAINT "evenements_signature_signataire_id_signataires_id_fk" FOREIGN KEY ("signataire_id") REFERENCES "public"."signataires"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures_enregistrees" ADD CONSTRAINT "signatures_enregistrees_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones_signature" ADD CONSTRAINT "zones_signature_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones_signature" ADD CONSTRAINT "zones_signature_demande_id_demandes_signature_id_fk" FOREIGN KEY ("demande_id") REFERENCES "public"."demandes_signature"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones_signature" ADD CONSTRAINT "zones_signature_signataire_id_signataires_id_fk" FOREIGN KEY ("signataire_id") REFERENCES "public"."signataires"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evenements_signature_demande_idx" ON "evenements_signature" USING btree ("demande_id","created_at");--> statement-breakpoint
CREATE INDEX "zones_signature_demande_idx" ON "zones_signature" USING btree ("demande_id","page");--> statement-breakpoint
CREATE INDEX "signataires_user_idx" ON "signataires" USING btree ("organization_id","user_id");--> statement-breakpoint
ALTER TABLE "demandes_signature" ADD CONSTRAINT "demandes_signature_relance" CHECK ("demandes_signature"."relance_jours" BETWEEN 0 AND 30);--> statement-breakpoint
ALTER TABLE "signataires" ADD CONSTRAINT "signataires_signature_mode" CHECK ("signataires"."signature_mode" IS NULL OR "signataires"."signature_mode" IN ('dessinee', 'tapee'));--> statement-breakpoint
ALTER TABLE "signataires" ADD CONSTRAINT "signataires_issue_unique" CHECK ("signataires"."signe_le" IS NULL OR "signataires"."refuse_le" IS NULL);--> statement-breakpoint
ALTER TABLE "zones_signature" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "evenements_signature" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "signatures_enregistrees" ENABLE ROW LEVEL SECURITY;
