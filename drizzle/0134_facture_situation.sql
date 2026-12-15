-- Facture d'une situation de travaux : la facture pointe sa situation (une
-- seule facture vivante par situation) et porte ses déductions, retenue de
-- garantie et remboursement de l'avance. net_a_payer = TTC − déductions,
-- calculé par la base : toute pièce existante y vaut son TTC.
ALTER TABLE "pieces_commerciales" ADD COLUMN "situation_id" uuid;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "retenue_garantie" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "avance_imputee" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "net_a_payer" bigint GENERATED ALWAYS AS (total_ttc - retenue_garantie - avance_imputee) STORED;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD CONSTRAINT "pieces_commerciales_situation_id_situations_travaux_id_fk" FOREIGN KEY ("situation_id") REFERENCES "public"."situations_travaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pieces_commerciales_situation_unique" ON "pieces_commerciales" USING btree ("situation_id") WHERE "pieces_commerciales"."situation_id" IS NOT NULL AND "pieces_commerciales"."statut" <> 'annulee' AND "pieces_commerciales"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD CONSTRAINT "pieces_commerciales_deductions" CHECK ("pieces_commerciales"."retenue_garantie" >= 0 AND "pieces_commerciales"."avance_imputee" >= 0 AND "pieces_commerciales"."retenue_garantie" + "pieces_commerciales"."avance_imputee" <= "pieces_commerciales"."total_ttc");