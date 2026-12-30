import "server-only";

import { after } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { fmt } from "@/lib/format";
import { moduleOuvert } from "@/lib/modules/garde";
import { symboleCourt } from "@/lib/reglages";
import { notifier } from "@/modules/communication/notifications";
import { parametre } from "@/lib/parametres";

/** Jours laissés au demandeur après le décaissement avant la première relance. */
export const delaiPreuveJours = (): number => parametre("preuveJours");
/** Jours entre deux relances tant que la preuve manque. */
export const relancePreuveJours = (): number => parametre("relancePreuveJours");

/**
 * Relance, dans la cloche, le demandeur d'un bon décaissé depuis
 * `delaiPreuveJours` jours qui n'a ni justificatif ni facture ou reçu
 * déposé dans les Archives ; de nouveau tous les `relancePreuveJours`
 * jours tant que la preuve manque. La relance ne bloque rien : le
 * collaborateur peut toujours demander d'autres bons (choix de la direction).
 *
 * Chaque bon se marque dans la requête qui le choisit : deux processus qui
 * passent en même temps ne relancent pas deux fois.
 */
export async function relancerPreuvesPour(organizationId: string): Promise<number> {
  const bons = await db.execute<{ id: string; numero: string; montant: string | number; motif: string; demandeur: string }>(sql`
    update bons_caisse b
    set preuve_rappelee_le = now()
    where b.organization_id = ${organizationId} and b.deleted_at is null
      and b.statut = 'decaisse' and b.justificatif_chemin is null
      and b.decaisse_le < now() - make_interval(days => ${delaiPreuveJours()})
      and (b.preuve_rappelee_le is null or b.preuve_rappelee_le < now() - make_interval(days => ${relancePreuveJours()}))
      and not exists (
        select 1 from archives p
        where p.organization_id = b.organization_id and p.bon_caisse_id = b.id
          and p.retiree_le is null and p.deleted_at is null
      )
    returning b.id, b.numero, b.montant, b.motif, b.demande_par_user_id as demandeur
  `);
  for (const b of bons) {
    await notifier(organizationId, [b.demandeur], {
      categorie: "bon",
      titre: `🧾 Preuve attendue : bon ${b.numero}`,
      corps: `${fmt(Number(b.montant))} ${symboleCourt()} décaissés pour « ${b.motif} » : déposez la facture ou le reçu.`,
      lien: `/tresorerie/caisse?q=${encodeURIComponent(b.numero)}`,
    });
  }
  return bons.length;
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Relances APRÈS la réponse, au plus une vérification par heure et par processus. */
export function relancerPreuvesApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("tresorerie")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    relancerPreuvesPour(organizationId).catch((erreur) => {
      console.error("Relance des preuves de bons de caisse", erreur);
    }),
  );
}
