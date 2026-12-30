import "server-only";

import { after } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { moduleOuvert } from "@/lib/modules/garde";
import { notifier } from "@/modules/communication/notifications";

import { rappelerFichesPour } from "../visas/attente";
import { noterEvenement } from "./donnees";
import { prevenirSignataires } from "./envoi";
import { nomApplication } from "@/lib/reglages";

/**
 * Fait vivre les demandes en cours : celles dont la date limite est passée
 * expirent, et leur demandeur l'apprend ; les signataires attendus sont
 * relancés tous les `relance_jours` jours.
 *
 * Chaque ligne se marque dans la requête qui la choisit : deux processus qui
 * passent en même temps ne relancent pas deux fois.
 */
export async function relancerSignaturesPour(organizationId: string): Promise<{ expirees: number; relances: number }> {
  const expirees = await db.execute<{ id: string; reference: string; user_id: string | null }>(sql`
    update demandes_signature
    set statut = 'expiree', updated_at = now()
    where organization_id = ${organizationId} and deleted_at is null
      and statut in ('envoyee', 'partielle') and expire_le <= now()
    returning id, reference, user_id
  `);
  for (const d of expirees) {
    await noterEvenement(organizationId, d.id, { type: "expiration", acteur: nomApplication() });
    if (d.user_id) {
      await notifier(organizationId, [d.user_id], {
        categorie: "signature",
        titre: `Demande de signature expirée : ${d.reference}`,
        corps: "Il manque des signatures. Reportez la date limite pour la reprendre où elle en est.",
        lien: `/documents/signatures/${d.id}`,
      });
    }
  }

  const aRelancer = await db.execute<{ id: string }>(sql`
    update signataires s
    set relance_le = now(), updated_at = now()
    from demandes_signature d
    where d.id = s.demande_id and d.organization_id = ${organizationId} and d.deleted_at is null
      and d.statut in ('envoyee', 'partielle') and d.relance_jours > 0 and d.chemin_original is not null
      and s.deleted_at is null and s.invite_le is not null and s.signe_le is null and s.refuse_le is null
      and coalesce(s.relance_le, s.invite_le) < now() - make_interval(days => d.relance_jours)
    returning s.id
  `);
  await prevenirSignataires(organizationId, aRelancer.map((s) => s.id), "relance");
  return { expirees: expirees.length, relances: aRelancer.length };
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Après la réponse, au plus une fois l'heure et par processus. */
export function relancerSignaturesApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("documents")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    Promise.all([relancerSignaturesPour(organizationId), rappelerFichesPour(organizationId)]).catch((erreur) => {
      console.error("Relances de signature", erreur);
    }),
  );
}
