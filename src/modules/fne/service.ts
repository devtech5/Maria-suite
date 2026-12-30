import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { tracerPour } from "@/lib/audit";
import { chiffrer, dechiffrer } from "@/lib/chiffrement";
import { reglages } from "@/lib/reglages";
import type { Transaction } from "@/lib/sequences";
import { lignesPiece, piecesCommerciales, reglementsPiece } from "@/modules/facturation/schema";
import { tiers } from "@/modules/tiers/schema";

import { corpsAvoir, corpsVente, lireReponse, modelePropose, motifsRefus, type FactureFne, type ModeleFne, type PaiementFne, type RegimeFne } from "./regles";
import { certificationsFne, reglagesFne } from "./schema";

/** Plateforme d'essai publiée par la DGI. Elle répond sans chiffrement : des factures d'essai seulement. */
export const ADRESSE_TEST = "http://54.247.95.108/ws";
const USAGE_CLE = "fne";
const DELAI_MS = 20_000;
/** Au-delà, un envoi « en cours » a été coupé en route : son sort est inconnu. */
const ENVOI_PERDU_MS = 2 * 60_000;

export type Environnement = "test" | "production";
export type StatutFne = "en_cours" | "certifiee" | "echec" | "incertaine";

/** La FNE est ivoirienne : ailleurs, ni onglet, ni bouton, ni envoi. */
export const fneDisponible = () => reglages().pays === "CI" && reglages().devise === "XOF";

export async function lireReglagesFne(organizationId: string) {
  const [r] = await db.select().from(reglagesFne).where(eq(reglagesFne.organizationId, organizationId)).limit(1);
  return r ?? null;
}

export interface SaisieReglagesFne {
  actif: boolean;
  environnement: Environnement;
  adresseProduction: string | null;
  /** Vide : la clé en place reste. */
  cleTest: string;
  cleProduction: string;
  etablissement: string;
  pointDeVente: string;
  regime: RegimeFne;
}

export async function enregistrerReglagesFne(organizationId: string, userId: string, s: SaisieReglagesFne): Promise<void> {
  const avant = await lireReglagesFne(organizationId);
  const cleTestChiffre = s.cleTest ? chiffrer(s.cleTest, USAGE_CLE) : (avant?.cleTestChiffre ?? null);
  const cleProductionChiffre = s.cleProduction ? chiffrer(s.cleProduction, USAGE_CLE) : (avant?.cleProductionChiffre ?? null);
  if (s.actif) {
    if (!s.etablissement || !s.pointDeVente) throw new Error("L'établissement et le point de vente sont requis pour activer la FNE.");
    if (s.environnement === "production" && !s.adresseProduction) throw new Error("L'adresse de production, remise par la DGI après validation, est requise.");
    if (!(s.environnement === "production" ? cleProductionChiffre : cleTestChiffre)) throw new Error("La clé de cette plateforme est requise : elle se lit dans « Paramétrage » de votre espace FNE.");
  }
  const valeurs = {
    actif: s.actif,
    environnement: s.environnement,
    adresseProduction: s.adresseProduction,
    cleTestChiffre,
    cleProductionChiffre,
    etablissement: s.etablissement,
    pointDeVente: s.pointDeVente,
    regime: s.regime,
  };
  await db
    .insert(reglagesFne)
    .values({ organizationId, ...valeurs })
    .onConflictDoUpdate({ target: reglagesFne.organizationId, set: { ...valeurs, updatedAt: new Date(), version: sql`${reglagesFne.version} + 1` } });
  // La clé n'entre jamais au journal, seulement le fait qu'elle a changé.
  await tracerPour(organizationId, userId, {
    action: "fne.regler",
    entite: "reglages_fne",
    entiteId: organizationId,
    apres: { actif: s.actif, environnement: s.environnement, etablissement: s.etablissement, pointDeVente: s.pointDeVente, regime: s.regime, cleChangee: Boolean(s.cleTest || s.cleProduction) },
  });
}

export interface CertificationVue {
  statut: StatutFne;
  environnement: Environnement;
  reference: string | null;
  jeton: string | null;
  soldeStickers: number | null;
  erreur: string | null;
  certifieeLe: Date | null;
}

type Ligne = typeof certificationsFne.$inferSelect;
const enVue = (c: Ligne): CertificationVue => {
  const perdu = c.statut === "en_cours" && Date.now() - c.envoyeeLe.getTime() > ENVOI_PERDU_MS;
  return {
    statut: perdu ? "incertaine" : c.statut,
    environnement: c.environnement as Environnement,
    reference: c.reference,
    jeton: c.jeton,
    soldeStickers: c.soldeStickers,
    erreur: perdu ? "L'envoi a été coupé avant la réponse de la DGI." : c.erreur,
    certifieeLe: c.certifieeLe,
  };
};

/** Ce que l'écran des factures doit savoir. Nul : FNE absente ou éteinte, rien ne s'affiche. */
export async function situationFne(organizationId: string): Promise<{ environnement: Environnement; certifications: Record<string, CertificationVue> } | null> {
  if (!fneDisponible()) return null;
  const r = await lireReglagesFne(organizationId);
  if (!r?.actif) return null;
  const lignes = await db
    .select()
    .from(certificationsFne)
    .where(and(eq(certificationsFne.organizationId, organizationId), eq(certificationsFne.environnement, r.environnement)));
  return { environnement: r.environnement as Environnement, certifications: Object.fromEntries(lignes.map((l) => [l.pieceId, enVue(l)])) };
}

/** Certification à imprimer : la vraie si elle existe, sinon celle d'essai. Reste lisible une fois la FNE éteinte. */
export async function certificationImprimee(organizationId: string, pieceId: string): Promise<CertificationVue | null> {
  const lignes = await db
    .select()
    .from(certificationsFne)
    .where(and(eq(certificationsFne.organizationId, organizationId), eq(certificationsFne.pieceId, pieceId), eq(certificationsFne.statut, "certifiee")));
  const c = lignes.find((l) => l.environnement === "production") ?? lignes[0];
  return c ? enVue(c) : null;
}

export interface SaisieCertification {
  modele: ModeleFne;
  paiement: PaiementFne;
  devise: string | null;
  cours: number | null;
}

async function lirePiece(organizationId: string, pieceId: string) {
  const [p] = await db
    .select({ piece: piecesCommerciales, client: { nom: tiers.nom, ncc: tiers.identifiantFiscal, telephone: tiers.telephone, email: tiers.email, pays: tiers.paysCode } })
    .from(piecesCommerciales)
    .innerJoin(tiers, eq(tiers.id, piecesCommerciales.clientId))
    .where(and(eq(piecesCommerciales.organizationId, organizationId), eq(piecesCommerciales.id, pieceId), isNull(piecesCommerciales.deletedAt)))
    .limit(1);
  return p ?? null;
}

const lireLignes = (organizationId: string, pieceId: string) =>
  db
    .select()
    .from(lignesPiece)
    .where(and(eq(lignesPiece.organizationId, organizationId), eq(lignesPiece.pieceId, pieceId)))
    .orderBy(asc(lignesPiece.ordre));

const MOYEN: Record<string, PaiementFne> = { especes: "cash", mobile_money: "mobile-money", banque: "transfer" };

/** Valeurs proposées avant l'envoi : le modèle suit le client, le paiement suit le premier règlement. */
export async function propositionFne(organizationId: string, pieceId: string): Promise<{ modele: ModeleFne; paiement: PaiementFne } | null> {
  const p = await lirePiece(organizationId, pieceId);
  if (!p) return null;
  const [reglement] = await db
    .select({ moyen: reglementsPiece.moyen })
    .from(reglementsPiece)
    .where(and(eq(reglementsPiece.organizationId, organizationId), eq(reglementsPiece.pieceId, pieceId), isNull(reglementsPiece.annuleLe)))
    .orderBy(asc(reglementsPiece.createdAt))
    .limit(1);
  return { modele: modelePropose({ etranger: Boolean(p.client.pays && p.client.pays !== "CI"), ncc: p.client.ncc }), paiement: reglement ? (MOYEN[reglement.moyen] ?? "deferred") : "deferred" };
}

/** Erreurs où la connexion ne s'est jamais ouverte : rien n'est parti, on peut réessayer. */
const JAMAIS_PARTI = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);
const codeReseau = (e: unknown): string => String((e as { cause?: { code?: unknown } })?.cause?.code ?? "");

type Issue = { statut: "certifiee"; reponse: NonNullable<ReturnType<typeof lireReponse>> } | { statut: "echec" | "incertaine"; erreur: string };

async function envoyer(url: string, cle: string, corps: unknown, appel: typeof fetch): Promise<Issue> {
  let reponse: Response;
  try {
    reponse = await appel(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${cle}` },
      body: JSON.stringify(corps),
      // Une redirection emporterait la clé et la facture ailleurs qu'à la DGI.
      redirect: "error",
      signal: AbortSignal.timeout(DELAI_MS),
    });
  } catch (erreur) {
    return JAMAIS_PARTI.has(codeReseau(erreur))
      ? { statut: "echec", erreur: "La plateforme de la DGI est injoignable. Rien n'a été envoyé." }
      : { statut: "incertaine", erreur: "La DGI n'a pas répondu à temps." };
  }
  const recu: unknown = await reponse.json().catch(() => null);
  if (reponse.ok) {
    const lue = lireReponse(recu);
    return lue ? { statut: "certifiee", reponse: lue } : { statut: "incertaine", erreur: "La réponse de la DGI est illisible." };
  }
  if (reponse.status === 401 || reponse.status === 403) return { statut: "echec", erreur: "La DGI a refusé la clé. Vérifiez-la dans Entreprise, onglet FNE." };
  if (reponse.status >= 500) return { statut: "incertaine", erreur: `La plateforme de la DGI est en panne (erreur ${reponse.status}).` };
  const detail = (recu as { message?: unknown } | null)?.message;
  const texte = Array.isArray(detail) ? detail.join(" ; ") : typeof detail === "string" ? detail : "";
  return { statut: "echec", erreur: `Refusée par la DGI${texte ? ` : ${texte.slice(0, 300)}` : ` (erreur ${reponse.status}).`}` };
}

/**
 * Certifie une facture émise ou un avoir. L'émission n'en dépend jamais :
 * c'est un geste à part, qu'un échec laisse à refaire.
 *
 * La ligne `en_cours` est posée AVANT l'appel, et une seule requête peut la
 * poser : deux clics n'achètent pas deux certifications. L'appel se fait hors
 * transaction, pour ne pas tenir la base pendant que la DGI répond.
 */
export async function certifierPiece(organizationId: string, userId: string, pieceId: string, saisie: SaisieCertification, appel: typeof fetch = fetch): Promise<CertificationVue> {
  if (!fneDisponible()) throw new Error("La FNE ne concerne que les entreprises de Côte d'Ivoire qui comptent en francs CFA.");
  const r = await lireReglagesFne(organizationId);
  if (!r?.actif) throw new Error("La FNE n'est pas activée.");
  const environnement = r.environnement as Environnement;
  const cleChiffree = environnement === "production" ? r.cleProductionChiffre : r.cleTestChiffre;
  const adresse = environnement === "production" ? r.adresseProduction : ADRESSE_TEST;
  if (!cleChiffree || !adresse) throw new Error("La clé ou l'adresse de la DGI manque dans Entreprise, onglet FNE.");

  const p = await lirePiece(organizationId, pieceId);
  if (!p || !p.piece.numero || p.piece.nature === "devis") throw new Error("Seule une facture ou un avoir émis se certifie.");
  if (p.piece.statut !== "emise") throw new Error("Cette pièce est annulée : elle ne se certifie pas.");
  const lignes = await lireLignes(organizationId, pieceId);

  let chemin: string;
  let corps: unknown;
  if (p.piece.nature === "facture") {
    const facture: FactureFne = {
      ...saisie,
      regime: r.regime as RegimeFne,
      etablissement: r.etablissement,
      pointDeVente: r.pointDeVente,
      client: p.client,
      numero: p.piece.numero,
      lignes: lignes.map((l) => ({ designation: l.designation, quantite: l.quantite, unite: l.unite, montantHt: l.montantHt, tauxTva: l.tauxTva })),
    };
    const motifs = motifsRefus(facture);
    if (motifs.length > 0) throw new Error(motifs.join(" "));
    chemin = "/external/invoices/sign";
    corps = corpsVente(facture);
  } else {
    const [origine] = p.piece.origineId
      ? await db
          .select()
          .from(certificationsFne)
          .where(and(eq(certificationsFne.organizationId, organizationId), eq(certificationsFne.pieceId, p.piece.origineId), eq(certificationsFne.environnement, environnement), eq(certificationsFne.statut, "certifiee")))
          .limit(1)
      : [];
    if (!origine) throw new Error("La facture d'origine n'est pas certifiée : son avoir n'a pas à l'être.");
    if (!origine.fneId) throw new Error("La facture d'origine a été rattachée à la main : établissez l'avoir sur la plateforme de la DGI.");
    const prepare = corpsAvoir(origine.articles, await lireLignes(organizationId, p.piece.origineId!), lignes);
    if ("refus" in prepare) throw new Error(prepare.refus);
    chemin = `/external/invoices/${encodeURIComponent(origine.fneId)}/refund`;
    corps = prepare;
  }

  const cle = dechiffrer(cleChiffree, USAGE_CLE);
  const maintenant = new Date();
  const [reservee] = await db
    .insert(certificationsFne)
    .values({ organizationId, pieceId, environnement, statut: "en_cours", envoyeeLe: maintenant, userId })
    .onConflictDoUpdate({
      target: [certificationsFne.pieceId, certificationsFne.environnement],
      set: { statut: "en_cours", erreur: null, envoyeeLe: maintenant, userId, updatedAt: maintenant, version: sql`${certificationsFne.version} + 1` },
      setWhere: eq(certificationsFne.statut, "echec"),
    })
    .returning({ id: certificationsFne.id });
  if (!reservee) throw new Error("Cette pièce est déjà certifiée, ou son envoi est à vérifier.");

  const issue = await envoyer(`${adresse}${chemin}`, cle, corps, appel);
  const [apres] = await db
    .update(certificationsFne)
    .set({
      statut: issue.statut,
      ...(issue.statut === "certifiee"
        ? { reference: issue.reponse.reference, jeton: issue.reponse.jeton, fneId: issue.reponse.fneId, articles: issue.reponse.articles, soldeStickers: issue.reponse.soldeStickers, certifieeLe: new Date(), erreur: null }
        : { erreur: issue.erreur }),
      updatedAt: new Date(),
    })
    .where(eq(certificationsFne.id, reservee.id))
    .returning();
  await tracerPour(organizationId, userId, { action: `fne.${issue.statut}`, entite: "piece_commerciale", entiteId: pieceId, apres: { numero: p.piece.numero, environnement, reference: apres.reference, erreur: apres.erreur } });
  return enVue(apres);
}

/**
 * Lève le doute sur un envoi sans réponse, après vérification dans l'espace
 * FNE : la facture y est (on recopie son numéro et son lien) ou n'y est pas
 * (elle pourra repartir).
 */
export async function leverDoute(organizationId: string, userId: string, pieceId: string, trouvee: { reference: string; jeton: string } | null): Promise<void> {
  const r = await lireReglagesFne(organizationId);
  if (!r) throw new Error("La FNE n'est pas réglée.");
  const [c] = await db
    .select()
    .from(certificationsFne)
    .where(and(eq(certificationsFne.organizationId, organizationId), eq(certificationsFne.pieceId, pieceId), eq(certificationsFne.environnement, r.environnement)))
    .limit(1);
  if (!c || enVue(c).statut !== "incertaine") throw new Error("Cet envoi n'est pas à vérifier.");
  const modifiees = await db
    .update(certificationsFne)
    .set({
      ...(trouvee
        ? { statut: "certifiee" as const, reference: trouvee.reference, jeton: trouvee.jeton, certifieeLe: new Date(), erreur: null }
        : { statut: "echec" as const, erreur: "Absente de l'espace FNE : à renvoyer." }),
      updatedAt: new Date(),
      version: sql`${certificationsFne.version} + 1`,
    })
    .where(and(eq(certificationsFne.id, c.id), eq(certificationsFne.version, c.version)))
    .returning({ id: certificationsFne.id });
  if (modifiees.length === 0) throw new Error("Cet envoi vient d'être traité par quelqu'un d'autre.");
  await tracerPour(organizationId, userId, { action: "fne.verifier", entite: "piece_commerciale", entiteId: pieceId, apres: { trouvee: Boolean(trouvee), reference: trouvee?.reference ?? null } });
}

/** Une pièce connue de la DGI (ou qui l'est peut-être) ne disparaît pas : elle se corrige par un avoir certifié. */
export async function refuserSiCertifiee(tx: Transaction, organizationId: string, pieceId: string, message: string): Promise<void> {
  const [c] = await tx
    .select({ id: certificationsFne.id })
    .from(certificationsFne)
    .where(and(eq(certificationsFne.organizationId, organizationId), eq(certificationsFne.pieceId, pieceId), eq(certificationsFne.environnement, "production"), sql`${certificationsFne.statut} <> 'echec'`))
    .limit(1);
  if (c) throw new Error(message);
}
