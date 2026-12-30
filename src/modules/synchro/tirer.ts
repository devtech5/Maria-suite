import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import type { SessionActive } from "@/lib/auth/session";
import { peut } from "@/lib/droits/garde";
import type { ChantierLocal, Instantane } from "@/lib/hors-ligne/instantane";
import { moduleOuvert } from "@/lib/modules/garde";
import { cheminMasque } from "@/lib/navigation";
import { accesContacts } from "@/modules/contacts/acces";
import { annuaireDe } from "@/modules/contacts/requetes";
import { chantiersOuverts, intervenantsActifs, journauxDuProjet, pageDuJour, presencesDuJour } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { FRACTIONS_JOURNEE, LIBELLE_METEO, LIBELLE_STATUT_JOURNAL, METEOS } from "@/modules/projets/journal-regles";
import { journauxChantier } from "@/modules/projets/journal-schema";
import { choixVisite } from "@/modules/projets/visites";
import { jourLocal } from "@/modules/presences/calcul";
import { listerTaches } from "@/modules/taches/requetes";
import { NATURES_BON } from "@/modules/tresorerie/calcul";
import { bonsCaisse, comptesTresorerie } from "@/modules/tresorerie/schema";
import { fuseauEntreprise } from "@/lib/reglages";

/** Chantiers ouverts repris au plus : un appareil de terrain n'en suit que quelques-uns. */
const CHANTIERS_MAX = 30;
/** Pages de journal récentes, par chantier. */
const JOURNAUX_PAR_CHANTIER = 14;

type Session = SessionActive & { organizationId: string };

/**
 * Ce qu'un compte emporte sur son appareil pour travailler sans réseau.
 *
 * Chaque partie suit EXACTEMENT les droits des écrans en ligne (mêmes
 * fonctions d'accès), les modules coupés et les entrées de menu masquées au
 * compte. Les données personnelles de l'annuaire n'en font jamais partie,
 * même pour qui tient l'annuaire : l'appareil peut être partagé ou perdu.
 */
export async function instantanePour(s: Session): Promise<Instantane> {
  const org = s.organizationId;
  const visible = (chemin: string) => !cheminMasque(chemin, s.entreesMasquees);
  const jour = jourLocal(new Date(), fuseauEntreprise());

  // ------------------------------------------------------------ chantiers
  const chantiers: ChantierLocal[] = [];
  let pointeQuelquePart = false;
  if (moduleOuvert("projet") && visible("/projets")) {
    for (const c of (await chantiersOuverts(org)).slice(0, CHANTIERS_MAX)) {
      const acces = await accesChantier(c.id);
      if (!acces || !acces.voir) continue;
      const [journaux, page, presences] = await Promise.all([
        journauxDuProjet(org, c.id, JOURNAUX_PAR_CHANTIER),
        pageDuJour(org, c.id, jour),
        acces.pointer ? presencesDuJour(org, c.id, jour) : Promise.resolve([]),
      ]);
      let version = 0;
      if (page) {
        const [v] = await db.select({ version: journauxChantier.version }).from(journauxChantier).where(eq(journauxChantier.id, page.id));
        version = v?.version ?? 0;
      }
      pointeQuelquePart ||= acces.pointer;
      chantiers.push({
        id: c.id,
        code: acces.projet.code,
        nom: acces.projet.nom,
        statut: acces.projet.statut,
        rediger: acces.rediger,
        pointer: acces.pointer,
        journaux: journaux.map((j) => ({ jour: j.jour, statut: j.statut, meteo: j.meteo, effectif: j.effectif, avancement: j.avancement, redacteur: j.redacteur })),
        pageDuJour: page && {
          id: page.id,
          version,
          statut: page.statut,
          meteo: page.meteo,
          arretIntemperies: page.arretIntemperies,
          effectifOuvriers: page.effectifOuvriers,
          effectifEncadrement: page.effectifEncadrement,
          effectifSousTraitants: page.effectifSousTraitants,
          travauxRealises: page.travauxRealises,
          avancement: page.avancement,
          epiConformes: page.epiConformes,
          securite: page.securite,
          incidents: page.incidents,
          decisions: page.decisions,
          observations: page.observations,
          materiels: page.materiels.map((m) => ({ sens: m.sens, designation: m.designation, quantite: m.quantite, unite: m.unite, reference: m.reference ?? null })),
          commentaire: page.commentaire,
        },
        presences: presences.map((p) => ({
          id: p.id,
          workerId: p.workerId,
          nom: p.nom,
          arrivee: p.arrivee.toISOString(),
          depart: p.depart?.toISOString() ?? null,
          fraction: p.fraction,
        })),
      });
    }
  }
  const intervenants = pointeQuelquePart
    ? (await intervenantsActifs(org)).map((w) => ({ id: w.id, code: w.code, nom: w.nom, qualification: w.qualification }))
    : [];

  // --------------------------------------------------------------- tâches
  let taches: Instantane["taches"] = null;
  if (moduleOuvert("taches") && visible("/taches") && (await peut("taches.consulter"))) {
    taches = (await listerTaches(org, s.userId, "miennes"))
      .filter((t) => t.statut === "a_faire" || t.statut === "en_cours")
      .slice(0, 200)
      .map((t) => ({ id: t.id, numero: t.numero, titre: t.titre, description: t.description, priorite: t.priorite, statut: t.statut, echeance: t.echeance, createur: t.createur }));
  }

  // -------------------------------------------------------- bons de caisse
  let bons: Instantane["bons"] = null;
  if (moduleOuvert("tresorerie") && visible("/tresorerie/caisse") && (await peut("tresorerie.bon.demander"))) {
    const [caisses, recents] = await Promise.all([
      db
        .select({ id: comptesTresorerie.id, nom: comptesTresorerie.nom, nature: comptesTresorerie.nature })
        .from(comptesTresorerie)
        .where(and(eq(comptesTresorerie.organizationId, org), eq(comptesTresorerie.actif, true), isNull(comptesTresorerie.deletedAt)))
        .orderBy(comptesTresorerie.nom),
      db
        .select({ id: bonsCaisse.id, numero: bonsCaisse.numero, montant: bonsCaisse.montant, statut: bonsCaisse.statut, beneficiaire: bonsCaisse.beneficiaire, motif: bonsCaisse.motif, creeLe: bonsCaisse.createdAt })
        .from(bonsCaisse)
        .where(and(eq(bonsCaisse.organizationId, org), eq(bonsCaisse.demandeParUserId, s.userId), isNull(bonsCaisse.deletedAt)))
        .orderBy(desc(bonsCaisse.createdAt))
        .limit(15),
    ]);
    bons = {
      // Un bon se paie en espèces ou en mobile money, jamais depuis la banque.
      caisses: caisses.filter((c) => c.nature !== "banque").map((c) => ({ id: c.id, nom: c.nom })),
      recents: recents.map((b) => ({ id: b.id, numero: b.numero, montant: b.montant, statut: b.statut, beneficiaire: b.beneficiaire, motif: b.motif, date: b.creeLe.toISOString() })),
    };
  }

  // -------------------------------------------------------------- annuaire
  let annuaire: Instantane["annuaire"] = null;
  if (moduleOuvert("contacts") && visible("/contacts") && (await accesContacts()).consulter) {
    annuaire = (await annuaireDe(org, false)).map((f) => ({
      nom: f.nom,
      poste: f.poste ?? null,
      service: f.service ?? null,
      emails: f.emails,
      numeros: f.numeros.map((n) => ({ numero: n.numero, nature: n.nature })),
    }));
  }

  // ----------------------------------------------------- rapports de visite
  const visites = moduleOuvert("projet") && visible("/projets/visites") && (await peut("projet.consulter")) ? await choixVisite(org) : null;

  return {
    format: 1,
    genereLe: new Date().toISOString(),
    compte: { userId: s.userId, nom: s.nom, email: s.email ?? "", entreprise: s.organizationNom ?? "" },
    fuseau: fuseauEntreprise(),
    jour,
    libelles: {
      meteos: METEOS.map((m) => ({ cle: m, libelle: LIBELLE_METEO[m] })),
      statutsJournal: { ...LIBELLE_STATUT_JOURNAL },
      fractions: FRACTIONS_JOURNEE.map((f) => ({ valeur: f.valeur, libelle: f.libelle })),
      natures: Object.entries(NATURES_BON).map(([cle, n]) => ({ cle, libelle: n.libelle })),
    },
    chantiers,
    intervenants,
    taches,
    bons,
    annuaire,
    visites,
  };
}
