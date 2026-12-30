ALTER TABLE "organizations" ADD COLUMN "organe_supreme" text;--> statement-breakpoint
UPDATE "organizations" SET "organe_supreme" = 'Assemblée des associés' WHERE "slug" = 'maria-group';
