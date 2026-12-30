import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { notifier } from "@/modules/communication/notifications";
import { commandeDetail } from "@/modules/achats/requetes";
import { attestationAImprimer } from "@/modules/personnes/attestations-donnees";
import { contratAImprimer } from "@/modules/personnes/contrats-donnees";
import { courrierDe } from "@/modules/documents/courriers";
import { noteDe } from "@/modules/presences/notes";
import { congeAImprimer, permissionAImprimer } from "@/modules/presences/requetes";
import { ordreComplet } from "@/modules/ordres-mission/ordres";
import { evaluationComplete } from "@/modules/taches/evaluations";
import { avanceTresorerie, bonCaisse } from "@/modules/tresorerie/requetes";
import { commandeInterne } from "@/modules/tresorerie/requetes-commandes-internes";

import { casesOuvertes, comptesDe, lireVisas, type FicheAViser } from "./donnees";
import { ficheAttestation, ficheAvance, ficheBonCaisse, ficheCommandeAchat, ficheCommandeInterne, ficheConge, ficheContrat, ficheCourrier, ficheEvaluation, ficheNoteService, ficheOrdreMission, fichePermission } from "./fiches";
import { titulairesVisas, type Titulaires } from "./postes";
import { faconsDeSigner, type CaseVisa, type Signataire, type TypeFiche } from "./regles";

/**
 * Jour où les fiches ont commencé à se signer dans l'application : les
 * précédentes l'ont été sur papier, on ne les réclame à personne.
 */
const DEBUT = "2026-12-29";
/** Passé un mois, une fiche sans signature a sans doute été signée sur papier. */
const JOURS = 30;
const PAR_TYPE = 60;

// `tous` à vrai : le compte passé aux bons (ici l'entreprise, à défaut) ne filtre rien.
type Charger = (org: string, t: Titulaires, id: string) => Promise<FicheAViser | null>;
const si = <T>(v: T | null | undefined, faire: (v: T) => FicheAViser) => (v ? faire(v) : null);

/**
 * Les fiches nominatives qu'on réclame. Rapports, bulletins, relevés et
 * fiches de chantier se signent depuis leur écran, sans être réclamés : il
 * s'en produit trop pour qu'une liste reste lisible.
 */
const RECLAMEES: Partial<Record<TypeFiche, { table: string; ouvertes: string; charger: Charger }>> = {
  bon_caisse: { table: "bons_caisse", ouvertes: "statut in ('approuve', 'decaisse')", charger: async (org, t, id) => si(await bonCaisse(org, org, true, id), (b) => ficheBonCaisse(t, b)) },
  commande_interne: { table: "bons_commande_interne", ouvertes: "statut = 'approuve'", charger: async (org, t, id) => si(await commandeInterne(org, org, true, id), (c) => ficheCommandeInterne(t, c)) },
  avance: { table: "avances_tresorerie", ouvertes: "annule_le is null", charger: async (org, t, id) => si(await avanceTresorerie(org, id), (a) => ficheAvance(t, a)) },
  commande_achat: { table: "commandes_achat", ouvertes: "statut not in ('brouillon', 'annulee')", charger: async (org, t, id) => si(await commandeDetail(org, id), (d) => ficheCommandeAchat(t, d.commande, d.lignes)) },
  conge: { table: "conges", ouvertes: "statut in ('demande', 'approuve')", charger: async (org, t, id) => si(await congeAImprimer(org, id), (c) => ficheConge(t, c)) },
  permission: { table: "demandes_permission", ouvertes: "statut in ('demande', 'approuve')", charger: async (org, t, id) => si(await permissionAImprimer(org, id), (p) => fichePermission(t, p)) },
  ordre_mission: { table: "ordres_mission", ouvertes: "statut in ('valide', 'regle')", charger: async (org, t, id) => si(await ordreComplet(org, id), (o) => ficheOrdreMission(t, o)) },
  evaluation: { table: "evaluations_collaborateurs", ouvertes: "statut = 'publiee'", charger: async (org, t, id) => si(await evaluationComplete(org, id), (e) => ficheEvaluation(t, e)) },
  contrat_travail: { table: "contrats_travail", ouvertes: "annule_le is null", charger: async (org, t, id) => si(await contratAImprimer(org, id), (c) => ficheContrat(t, c)) },
  attestation_travail: { table: "attestations_travail", ouvertes: "annule_le is null", charger: async (org, t, id) => si(await attestationAImprimer(org, id), (a) => ficheAttestation(t, a)) },
  note_service: { table: "notes_service", ouvertes: "statut = 'publiee'", charger: async (org, t, id) => si(await noteDe(org, id), (n) => ficheNoteService(t, n)) },
  courrier: {
    table: "courriers",
    // On signe un courrier validé, pas un brouillon.
    ouvertes: "statut = 'valide'",
    // Un signataire sans compte signe sur papier ; qui signe sa propre lettre sait qu'elle l'attend.
    charger: async (org, t, id) => {
      const c = await courrierDe(org, id);
      const f = c && ficheCourrier(t, c);
      return f && f.cases.some((x) => comptesDe(x).length > 0 && !comptesDe(x).includes(c.redigeParUserId ?? "")) ? f : null;
    },
  },
};

export interface FicheEnAttente {
  fiche: FicheAViser;
  creeLe: Date;
  /** Les cases dont c'est le tour. */
  ouvertes: CaseVisa[];
  /** Comptes qui l'ont déjà signée : ils ne signent plus pour ordre. */
  signataires: string[];
}

/** Les fiches du mois qui attendent une signature, la plus récente en tête. */
export async function fichesEnAttente(organizationId: string): Promise<FicheEnAttente[]> {
  const titulaires = await titulairesVisas(organizationId);
  const parType = await Promise.all(
    (Object.keys(RECLAMEES) as TypeFiche[]).map(async (type) => {
      const { table, ouvertes, charger } = RECLAMEES[type]!;
      const ids = await db.execute<{ id: string; cree_le: string | Date }>(sql`
        select id, created_at as cree_le from ${sql.identifier(table)}
        where organization_id = ${organizationId} and deleted_at is null and ${sql.raw(ouvertes)}
          and created_at >= greatest(${DEBUT}::date, current_date - ${JOURS}::int)
        order by created_at desc limit ${PAR_TYPE}`);
      const lignes = await Promise.all(
        ids.map(async ({ id, cree_le }) => {
          const fiche = await charger(organizationId, titulaires, id);
          if (!fiche || fiche.fermee) return null;
          const lu = await lireVisas(organizationId, fiche);
          const attendues = casesOuvertes(lu);
          return attendues.length > 0 ? { fiche, creeLe: new Date(cree_le), ouvertes: attendues, signataires: lu.valables.flatMap((s) => s.userId ?? []) } : null;
        }),
      );
      return lignes.filter((l) => l !== null);
    }),
  );
  return parType.flat().sort((a, b) => b.creeLe.getTime() - a.creeLe.getTime());
}

export interface FicheASigner {
  type: TypeFiche;
  numero: string;
  titre: string;
  lien: string;
  qualite: string;
}

/**
 * Celles qui m'attendent, moi : mes cases, et celles dont personne n'est
 * titulaire et que mon droit me laisse signer. Quand le titulaire a un
 * compte, c'est à lui qu'on les réclame ; un autre peut toujours signer pour
 * ordre depuis la fiche.
 */
export async function fichesASigner(organizationId: string, qui: Signataire): Promise<FicheASigner[]> {
  return (await fichesEnAttente(organizationId)).flatMap(({ fiche, ouvertes, signataires }) => {
    const mienne = (x: CaseVisa) => comptesDe(x).includes(qui.userId);
    const engage = signataires.includes(qui.userId) || fiche.cases.some(mienne);
    const c = ouvertes.find(mienne) ?? ouvertes.find((x) => comptesDe(x).length === 0 && !x.surPlace && faconsDeSigner(x, qui, engage).some((f) => f.facon === "compte"));
    return c ? [{ type: fiche.type, numero: fiche.numero, titre: fiche.titre, lien: fiche.lien, qualite: c.qualite }] : [];
  });
}

const TITRE_RAPPEL = "Des fiches attendent votre signature";

/**
 * Un seul rappel groupé par personne : dans la journée quand une nouvelle
 * fiche l'attend, sinon une fois par semaine tant qu'il en reste.
 */
export async function rappelerFichesPour(organizationId: string): Promise<number> {
  const parCompte = new Map<string, FicheEnAttente[]>();
  for (const f of await fichesEnAttente(organizationId)) {
    for (const u of new Set(f.ouvertes.flatMap(comptesDe))) {
      parCompte.set(u, [...(parCompte.get(u) ?? []), f]);
    }
  }
  if (parCompte.size === 0) return 0;
  const rappels = await db.execute<{ user_id: string; le: string | Date }>(sql`
    select user_id, max(created_at) as le from notifications
    where organization_id = ${organizationId} and lien = '/a-signer' and titre = ${TITRE_RAPPEL}
    group by user_id`);
  const derniers = new Map(rappels.map((r) => [r.user_id, new Date(r.le).getTime()]));
  const JOUR = 86_400_000;
  let envoyes = 0;
  for (const [userId, fiches] of parCompte) {
    const dernier = derniers.get(userId) ?? 0;
    const delai = fiches.some((f) => f.creeLe.getTime() > dernier) ? JOUR : 7 * JOUR;
    if (Date.now() - dernier < delai) continue;
    await notifier(organizationId, [userId], {
      categorie: "signature",
      titre: TITRE_RAPPEL,
      corps: fiches.length === 1 ? `${fiches[0].fiche.numero} : ${fiches[0].fiche.titre}` : `${fiches.length} fiches, dont ${fiches.slice(0, 3).map((f) => f.fiche.numero).join(", ")}.`,
      lien: "/a-signer",
    });
    envoyes++;
  }
  return envoyes;
}
