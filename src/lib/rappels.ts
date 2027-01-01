import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { memberships } from "@/db/schema";
import { env } from "@/env";
import { erreursDepuis } from "@/lib/erreurs-recentes";
import { rappelerActiviteApresReponse } from "@/modules/activite-commerciale/rappels";
import { rappelerAuditApresReponse } from "@/modules/audit-interne/requetes";
import { notifier } from "@/modules/communication/notifications";
import { relancerDossierApresReponse } from "@/modules/comptabilite/dossier";
import { rappelerEcheancesApresReponse } from "@/modules/comptabilite/programme";
import { relancerApresReponse as relancerCourrier } from "@/modules/courrier/requetes";
import { relancerCourriersApresReponse } from "@/modules/courriers/donnees";
import { rappelerConsultantsApresReponse } from "@/modules/consultants/requetes";
import { rappelerApresReponse as rappelerSuivisClients } from "@/modules/crm/rappels";
import { relancerSignaturesApresReponse } from "@/modules/documents/signatures/relances";
import { annoncerApresReponse } from "@/modules/personnes/anniversaires-annonces";
import { echangerApresReponse } from "@/modules/support/echange";
import { creerTachesDuesApresReponse } from "@/modules/taches/recurrences";
import { rappelerRapportsApresReponse } from "@/modules/taches/rapports";
import { relancerApresReponse as relancerTransmissions } from "@/modules/transmissions/requetes";
import { relancerPreuvesApresReponse } from "@/modules/tresorerie/rappels-preuves";
import { purgerApresReponse } from "@/modules/visiteurs/requetes";

/**
 * Tous les rappels de l'entreprise. Chacun se freine et se dédoublonne
 * lui-même : l'appeler souvent ne prévient pas deux fois.
 *
 * Appelé à chaque page ouverte, ET par la minuterie du serveur
 * (`src/lib/minuterie.ts`) : un samedi sans visite, les rappels partent quand
 * même. Un rappel nouveau s'ajoute ici, pas dans la coque.
 */
export function lancerRappels(organizationId: string): void {
  annoncerApresReponse(organizationId);
  // Photos de visiteurs encore stockées : effacées.
  purgerApresReponse(organizationId);
  // Courrier imputé resté sans réponse à son délai.
  relancerCourrier(organizationId);
  relancerCourriersApresReponse(organizationId);
  relancerTransmissions(organizationId);
  // Suivis clients du jour et devis restés sans réponse.
  rappelerSuivisClients(organizationId);
  // Rapport commercial de la semaine : le vendredi à 15 h, puis à la Gérance passé 16 h 30.
  rappelerActiviteApresReponse(organizationId);
  // Rapport du jour non soumis à 17 h 30, récapitulatif de la semaine le vendredi soir.
  rappelerRapportsApresReponse(organizationId);
  // Tâches qui se répètent : celles dont l'échéance approche.
  creerTachesDuesApresReponse(organizationId);
  relancerDossierApresReponse(organizationId);
  // Échéance fiscale à moins de sept jours, ou dépassée.
  rappelerEcheancesApresReponse(organizationId);
  // Contrat d'un cabinet à renouveler, mission ou recommandation en retard.
  rappelerConsultantsApresReponse(organizationId);
  // Nouveau point critique de l'audit interne, correction en retard.
  rappelerAuditApresReponse(organizationId);
  // Bon de caisse décaissé sans facture ni reçu.
  relancerPreuvesApresReponse(organizationId);
  relancerSignaturesApresReponse(organizationId);
  // Retours envoyés à l'éditeur, réponses et nouvelle version reçues.
  echangerApresReponse(organizationId);
}

const jetonAttendu = () => createHmac("sha256", env.AUTH_SECRET).update("minuterie").digest();

/** Seul le serveur lui-même connaît ce jeton, dérivé d'`AUTH_SECRET`. */
export function jetonValide(recu: string | null): boolean {
  const attendu = jetonAttendu();
  const octets = Buffer.from(recu ?? "", "hex");
  return octets.length === attendu.length && timingSafeEqual(octets, attendu);
}

/** Pas plus d'une alerte par heure : une panne longue ne noie pas la cloche. */
const PAS_ALERTE_MS = 60 * 60_000;
const suivi = globalThis as { mariaAlerteErreurs?: number };

/** Prévient le propriétaire des erreurs du serveur depuis la dernière alerte. Sans leur message : il peut citer une donnée. */
export async function alerterErreurs(organizationId: string, maintenant = Date.now()): Promise<number> {
  const depuis = suivi.mariaAlerteErreurs ?? 0;
  if (maintenant - depuis < PAS_ALERTE_MS) return 0;
  const erreurs = erreursDepuis(depuis);
  if (erreurs.length === 0) return 0;
  suivi.mariaAlerteErreurs = maintenant;
  const proprietaires = await db.select({ id: memberships.userId, org: memberships.organizationId }).from(memberships).where(eq(memberships.isOwner, true));
  const chemins = [...new Set(erreurs.map((e) => e.chemin.split("?")[0]))].slice(0, 5).join(", ");
  await notifier(
    organizationId,
    proprietaires.filter((p) => p.org === organizationId).map((p) => p.id),
    {
      categorie: "systeme",
      titre: erreurs.length === 1 ? "Une erreur du serveur" : `${erreurs.length} erreurs du serveur`,
      corps: `Écran${chemins.includes(",") ? "s" : ""} : ${chemins}. Dernier code : ${erreurs[erreurs.length - 1].digest}.`,
    },
  );
  return erreurs.length;
}
