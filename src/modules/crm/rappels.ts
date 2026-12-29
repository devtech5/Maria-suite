import "server-only";

import { after } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { moduleOuvert } from "@/lib/modules/garde";
import { notifier } from "@/modules/communication/notifications";
import { aujourdhuiPour } from "@/modules/reglement/requetes";

import { DELAI_RELANCE_DEVIS_JOURS, limiteRelanceDevis } from "./regles";

/**
 * Rappels de la relation client, posés dans la cloche :
 * - un suivi planifié sur une fiche client, le jour venu, à son responsable ;
 * - un devis envoyé resté sans réponse `DELAI_RELANCE_DEVIS_JOURS` jours ouvrés, à
 *   son auteur et au commercial qui le porte — de nouveau tous les
 *   `DELAI_RELANCE_DEVIS_JOURS` jours ouvrés tant qu'il n'est ni relancé, ni accepté,
 *   ni refusé.
 *
 * Chaque rappel se marque dans la même requête qui le choisit : deux
 * processus qui passent en même temps ne le posent pas deux fois.
 */
export async function rappelerPour(organizationId: string): Promise<number> {
  const aujourdhui = await aujourdhuiPour(organizationId);
  const limite = limiteRelanceDevis(aujourdhui);
  let poses = 0;

  const suivis = await db.execute<{ id: string; qui: string | null; client: string; objet: string; date_echange: string | Date; tiers_id: string | null }>(sql`
    update echanges_clients e
    set rappel_le = now()
    where e.organization_id = ${organizationId} and e.deleted_at is null
      and e.statut = 'prevue' and e.rappel_le is null and e.date_echange <= ${aujourdhui}
    returning e.id, coalesce(e.responsable_user_id, e.cree_par) as qui, coalesce(
      (select nom from tiers t where t.id = e.tiers_id),
      e.interlocuteur,
      (select nom from projets p where p.id = e.projet_id),
      'Chantier repéré') as client, e.objet, e.date_echange, e.tiers_id
  `);
  for (const s of suivis) {
    if (!s.qui) continue;
    const jour = s.date_echange instanceof Date ? s.date_echange.toISOString().slice(0, 10) : String(s.date_echange).slice(0, 10);
    await notifier(organizationId, [s.qui], {
      categorie: "crm",
      titre: `${jour < aujourdhui ? "⏰ Suivi en retard" : "📞 Suivi du jour"} : ${s.client}`,
      corps: `${s.objet} · prévu le ${jour.split("-").reverse().join("/")}`,
      lien: s.tiers_id ? `/commercial?q=${encodeURIComponent(s.client)}` : "/commercial/activite",
    });
    poses++;
  }

  const devis = await db.execute<{ id: string; numero: string; client_nom: string; auteur: string | null; commercial: string | null }>(sql`
    update pieces_commerciales p
    set relance_rappelee_le = now()
    where p.organization_id = ${organizationId} and p.deleted_at is null
      and p.nature = 'devis' and p.statut = 'emise'
      and p.date_piece <= ${limite}::date
      and (p.derniere_relance_le is null or p.derniere_relance_le::date <= ${limite}::date)
      and (p.relance_rappelee_le is null or p.relance_rappelee_le::date <= ${limite}::date)
    returning p.id, p.numero, p.client_nom, p.user_id as auteur,
      (select user_id from commerciaux c where c.id = p.commercial_id) as commercial
  `);
  for (const d of devis) {
    const qui = [d.auteur, d.commercial].filter((u): u is string => Boolean(u));
    await notifier(organizationId, qui, {
      categorie: "crm",
      titre: `📄 Devis sans réponse : ${d.numero}`,
      corps: `${d.client_nom} n'a ni accepté ni refusé depuis ${DELAI_RELANCE_DEVIS_JOURS} jours ouvrés : relancez-le.`,
      lien: `/commercial/factures?q=${encodeURIComponent(d.numero)}`,
    });
    poses++;
  }
  return poses;
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Rappels APRÈS la réponse, au plus une vérification par heure et par processus. */
export function rappelerApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("tiers")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    rappelerPour(organizationId).catch((erreur) => {
      console.error("Rappels de la relation client", erreur);
    }),
  );
}
