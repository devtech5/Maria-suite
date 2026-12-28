import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { syncMutations, users } from "@/db/schema";
import type { SessionActive } from "@/lib/auth/session";
import { conflitJournal, DELAI_REPRISE_MS, type Mutation, type ReponseMutation, type TypeMutation } from "@/lib/hors-ligne/regles";
import { cheminMasque } from "@/lib/navigation";
import { enregistrerJournal, pointerArrivee, pointerDepart } from "@/modules/projets/journal-actions";
import { journauxChantier, presencesChantier } from "@/modules/projets/journal-schema";
import { agirSurTache } from "@/modules/taches/actions";
import { demanderBon } from "@/modules/tresorerie/actions";
import { bonsCaisse } from "@/modules/tresorerie/schema";

type Session = SessionActive & { organizationId: string };
type Resultat = { ok: boolean; message: string };

/** L'écran d'où vient chaque saisie : une entrée masquée au compte la ferme aussi hors ligne. */
const ECRAN: Record<TypeMutation, string> = {
  "journal.enregistrer": "/projets",
  "presence.arrivee": "/projets",
  "presence.depart": "/projets",
  "bon.demander": "/tresorerie/caisse",
  "tache.geste": "/taches",
};

function cible(m: Mutation): { entityId: string; operation: "creer" | "modifier" } {
  switch (m.type) {
    case "journal.enregistrer":
      return { entityId: m.donnees.projetId, operation: "modifier" };
    case "presence.arrivee":
      return { entityId: m.donnees.presenceId, operation: "creer" };
    case "presence.depart":
      return { entityId: m.donnees.presenceId, operation: "modifier" };
    case "bon.demander":
      return { entityId: m.donnees.bonId, operation: "creer" };
    case "tache.geste":
      return { entityId: m.donnees.tacheId, operation: "modifier" };
  }
}

function formulaire(champs: Record<string, string | string[]>): FormData {
  const d = new FormData();
  for (const [cle, valeur] of Object.entries(champs)) {
    for (const v of Array.isArray(valeur) ? valeur : [valeur]) d.append(cle, v);
  }
  return d;
}

/**
 * Applique une saisie faite hors ligne, par la MÊME action que l'écran en
 * ligne : droits, contrôles, numérotation, notifications et journal d'audit
 * sont ceux du module, rien n'est réécrit ici. Seuls s'ajoutent la détection
 * de conflit et l'idempotence par identifiant.
 */
async function executer(s: Session, m: Mutation): Promise<Resultat | { conflit: string }> {
  switch (m.type) {
    case "journal.enregistrer": {
      const d = m.donnees;
      const [courante] = await db
        .select({ version: journauxChantier.version, redacteur: users.fullName })
        .from(journauxChantier)
        .leftJoin(users, eq(users.id, journauxChantier.redigeParUserId))
        .where(and(eq(journauxChantier.organizationId, s.organizationId), eq(journauxChantier.projetId, d.projetId), eq(journauxChantier.jour, d.jour), eq(journauxChantier.modele, "journal"), isNull(journauxChantier.deletedAt)));
      if (conflitJournal(m.baseVersion, courante?.version ?? null, d.forcer === true)) {
        return {
          conflit: `La page du ${d.jour.split("-").reverse().join("/")} a été modifiée en ligne${courante?.redacteur ? ` par ${courante.redacteur}` : ""} pendant que vous étiez hors ligne.`,
        };
      }
      return enregistrerJournal(
        d.projetId,
        d.jour,
        formulaire({
          meteo: d.meteo,
          arretIntemperies: d.arretIntemperies ? "1" : "",
          effectifOuvriers: d.effectifOuvriers,
          effectifEncadrement: d.effectifEncadrement,
          effectifSousTraitants: d.effectifSousTraitants,
          travauxRealises: d.travauxRealises,
          avancement: d.avancement,
          epiConformes: d.epiConformes,
          securite: d.securite,
          incidents: d.incidents,
          decisions: d.decisions,
          observations: d.observations,
          materielSens: d.materiels.map((l) => l.sens),
          materielDesignation: d.materiels.map((l) => l.designation),
          materielQuantite: d.materiels.map((l) => l.quantite),
          materielUnite: d.materiels.map((l) => l.unite),
          materielReference: d.materiels.map((l) => l.reference),
          soumettre: d.soumettre ? "1" : "",
        }),
      );
    }
    case "presence.arrivee": {
      const d = m.donnees;
      const [deja] = await db.select({ id: presencesChantier.id }).from(presencesChantier).where(and(eq(presencesChantier.organizationId, s.organizationId), eq(presencesChantier.id, d.presenceId)));
      if (deja) return { ok: true, message: "Arrivée déjà enregistrée." };
      return pointerArrivee(d.projetId, d.jour, formulaire({ workerId: d.workerId, heure: d.heure, presenceId: d.presenceId }));
    }
    case "presence.depart": {
      const d = m.donnees;
      return pointerDepart(d.projetId, d.presenceId, d.heure, d.fraction);
    }
    case "bon.demander": {
      const d = m.donnees;
      const [deja] = await db.select({ numero: bonsCaisse.numero }).from(bonsCaisse).where(and(eq(bonsCaisse.organizationId, s.organizationId), eq(bonsCaisse.id, d.bonId)));
      if (deja) return { ok: true, message: `Bon ${deja.numero} déjà enregistré.` };
      return demanderBon(formulaire({ bonId: d.bonId, caisseId: d.caisseId, nature: d.nature, montant: d.montant, beneficiaire: d.beneficiaire, motif: d.motif }));
    }
    case "tache.geste":
      return agirSurTache(m.donnees.tacheId, m.donnees.geste, m.donnees.compteRendu);
  }
}

async function noter(id: string, issue: "appliquee" | "rejetee" | "conflit", message: string) {
  await db
    .update(syncMutations)
    .set({ status: issue, error: message.slice(0, 500), appliedAt: issue === "appliquee" ? new Date() : null, updatedAt: new Date() })
    .where(eq(syncMutations.id, id));
}

/**
 * Applique un lot de saisies d'un appareil, dans l'ordre où elles ont été
 * prises. Idempotent : un identifiant déjà traité rend son issue d'origine,
 * sans rien rejouer. Un refus n'arrête pas le lot ; il reste visible sur
 * l'appareil pour qu'une personne le lise.
 */
export async function appliquerLot(s: Session, appareil: string, lot: readonly Mutation[]): Promise<ReponseMutation[]> {
  const reponses: ReponseMutation[] = [];
  for (const m of [...lot].sort((a, b) => a.rang - b.rang)) {
    const [connue] = await db
      .select({ userId: syncMutations.userId, status: syncMutations.status, error: syncMutations.error, majLe: syncMutations.updatedAt })
      .from(syncMutations)
      .where(and(eq(syncMutations.id, m.id), eq(syncMutations.organizationId, s.organizationId)));

    if (connue) {
      if (connue.userId !== s.userId) {
        reponses.push({ id: m.id, issue: "rejetee", message: "Saisie inconnue pour ce compte." });
        continue;
      }
      if (connue.status !== "en_attente") {
        reponses.push({ id: m.id, issue: connue.status, message: connue.error ?? (connue.status === "appliquee" ? "Déjà envoyée." : "") });
        continue;
      }
      // Un envoi précédent tourne encore : on ne double pas.
      if (Date.now() - connue.majLe.getTime() < DELAI_REPRISE_MS) {
        reponses.push({ id: m.id, issue: "en_cours", message: "Envoi en cours." });
        continue;
      }
      // Envoi interrompu : rejoué. Chaque saisie est idempotente au module
      // (identifiants de l'appareil, page du jour unique, transitions de statut).
      await db.update(syncMutations).set({ updatedAt: new Date() }).where(eq(syncMutations.id, m.id));
    } else {
      const { entityId, operation } = cible(m);
      const inseree = await db
        .insert(syncMutations)
        .values({
          id: m.id,
          organizationId: s.organizationId,
          userId: s.userId,
          deviceId: appareil,
          entityType: m.type,
          entityId,
          operation,
          payload: m.donnees,
          clientSeq: m.rang,
          clientCreatedAt: new Date(m.creeLe),
          baseVersion: m.baseVersion,
        })
        .onConflictDoNothing()
        .returning({ id: syncMutations.id });
      if (inseree.length === 0) {
        reponses.push({ id: m.id, issue: "en_cours", message: "Envoi en cours." });
        continue;
      }
    }

    if (cheminMasque(ECRAN[m.type], s.entreesMasquees)) {
      const message = "Cet écran vous a été fermé : la saisie n'est pas enregistrée.";
      await noter(m.id, "rejetee", message);
      reponses.push({ id: m.id, issue: "rejetee", message });
      continue;
    }

    let r: Resultat | { conflit: string };
    try {
      r = await executer(s, m);
    } catch (erreur) {
      console.error("Synchronisation : saisie refusée", m.type, erreur);
      r = { ok: false, message: "L'enregistrement n'a pas abouti au serveur." };
    }
    if ("conflit" in r) {
      await noter(m.id, "conflit", r.conflit);
      reponses.push({ id: m.id, issue: "conflit", message: r.conflit });
    } else {
      await noter(m.id, r.ok ? "appliquee" : "rejetee", r.message);
      reponses.push({ id: m.id, issue: r.ok ? "appliquee" : "rejetee", message: r.message });
    }
  }
  return reponses;
}
