import "server-only";

import { after } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { notifier } from "@/modules/communication/notifications";
import { maintenantPour } from "@/modules/taches/rapports";

import { heureDuRappel, heureDuRetard, limiteRapport, lundiDe } from "./regles";
import { commerciauxSuivis } from "./requetes";
import { rapportsCommerciaux } from "./schema";
import { heureTexte } from "@/lib/parametres";

/**
 * Marque un rappel sur le rapport de la semaine, créé en brouillon s'il
 * n'existe pas. Vrai une seule fois : deux processus qui passent en même temps
 * ne préviennent pas deux fois.
 */
async function marquer(organizationId: string, commercialId: string, semaine: string, quoi: "rappele_le" | "retard_signale_le"): Promise<boolean> {
  await db.insert(rapportsCommerciaux).values({ id: newId(), organizationId, commercialId, semaine }).onConflictDoNothing();
  const colonne = sql.raw(quoi);
  const pris = await db.execute<{ id: string }>(sql`
    update rapports_commerciaux set ${colonne} = now()
    where organization_id = ${organizationId} and commercial_id = ${commercialId} and semaine = ${semaine}::date
      and statut = 'brouillon' and ${colonne} is null
    returning id
  `);
  return pris.length > 0;
}

/** Vendredi, une heure et demie avant la limite : le commercial en retard est prévenu. Passé la limite : la Gérance sait qui n'a rien transmis. */
export async function rappelerActivite(organizationId: string, instant = new Date()): Promise<number> {
  const i = await maintenantPour(organizationId, instant);
  const rappel = heureDuRappel(i);
  const retard = heureDuRetard(i);
  if (!rappel && !retard) return 0;
  const lundi = lundiDe(i.jour);
  let poses = 0;
  for (const c of await commerciauxSuivis(organizationId)) {
    if (rappel && c.userId && (await marquer(organizationId, c.id, lundi, "rappele_le"))) {
      await notifier(organizationId, [c.userId], {
        categorie: "crm",
        titre: `📊 Votre rapport de la semaine est attendu avant ${heureTexte(limiteRapport())}`,
        corps: "Les chiffres sont déjà remplis : ajoutez les faits marquants et transmettez-le à la Gérance.",
        lien: "/commercial/activite/rapports",
      });
      poses++;
    }
    if (retard && (await marquer(organizationId, c.id, lundi, "retard_signale_le"))) {
      const gerance = (await utilisateursAyantDroit(organizationId, "commercial.prospection.superviser")).filter((u) => u !== c.userId);
      await notifier(organizationId, gerance, {
        categorie: "crm",
        titre: `⏰ Rapport commercial non transmis : ${c.nom}`,
        corps: `Il était attendu vendredi avant ${heureTexte(limiteRapport())}.`,
        lien: "/commercial/activite/rapports",
      });
      poses++;
    }
  }
  return poses;
}

const PAS_MS = 15 * 60_000;
const verifiees = new Map<string, number>();

/** Rappels APRÈS la réponse, au plus une vérification par quart d'heure et par processus. */
export function rappelerActiviteApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("tiers")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    rappelerActivite(organizationId).catch((erreur) => {
      console.error("Rappels de l'activité commerciale", erreur);
    }),
  );
}
