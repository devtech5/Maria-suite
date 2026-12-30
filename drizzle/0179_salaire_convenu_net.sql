ALTER TABLE "employees" ADD COLUMN "net_convenu" bigint;--> statement-breakpoint
ALTER TABLE "bulletins_paie" ADD COLUMN "net_convenu" bigint;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_net_convenu" CHECK ("employees"."net_convenu" IS NULL OR "employees"."net_convenu" > 0);