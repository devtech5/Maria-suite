import "server-only";

import { createHash } from "node:crypto";

import { and, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import { signerLien, verifierLien } from "@/lib/liens-publics";
import { notifier } from "@/modules/communication/notifications";

import { circuitsSignature, signaturesEnregistrees, signaturesFiches } from "../schema";
import type { Origine } from "../signatures/donnees";
import { verifierSaisie, type ModeTrace } from "../signatures/regles";
import { titulairesVisas } from "./postes";
import { appliquerCircuit, casePrecedente, CIRCUITS_DEPART, estTypeFiche, faconsDeSigner, PLACE_POSTE, TYPES_FICHE, type CaseImprimee, type CaseVisa, type FaconDeSigner, type Signataire, type TypeFiche } from "./regles";

/** Une fiche telle que l'écran la montre, à signer ou déjà signée. */
export interface FicheAViser {
  type: TypeFiche;
  /** Identifiant, ou période quand la fiche se calcule. */
  cle: string;
  numero: string;
  /** Ce que lira le registre : bénéficiaire, objet, montant. */
  titre: string;
  lien: string;
  /**
   * Ce que la signature couvre. Y mettre le FOND de la fiche (montant, dates,
   * bénéficiaire, articles), jamais son avancement : un bon approuvé puis
   * décaissé reste celui qu'on a signé.
   */
  faits: unknown;
  cases: readonly CaseVisa[];
  /** Fiche annulée, refusée, en brouillon : on lit ses signatures, on n'en ajoute pas. */
  fermee?: boolean;
}

/** Ce que la fiche disait, réduit à une empreinte. */
export const empreinteFiche = (f: Pick<FicheAViser, "type" | "cle" | "faits">) =>
  createHash("sha256").update(JSON.stringify([f.type, f.cle, f.faits])).digest("hex");

// ------------------------------------------------------------------- billet

/**
 * Le billet : ce que l'écran a montré et à qui, scellé par le serveur. L'écran
 * a déjà vérifié le droit de lire la fiche et de signer cette case ; l'action
 * n'accepte que ce billet, jamais une fiche décrite par le navigateur. On
 * signe donc exactement ce qu'on a lu : si la fiche change entre-temps, son
 * empreinte aussi, et la case réapparaît à signer.
 */
interface Billet {
  org: string;
  par: string;
  type: TypeFiche;
  fiche: string;
  numero: string;
  titre: string;
  lien: string;
  empreinte: string;
  place: string;
  qualite: string;
  /** Vide : personne présente dont le nom se saisit au moment de signer. */
  nom: string;
  facon: FaconDeSigner["facon"];
  pourOrdre: string | null;
  /** La case lui revient en propre. */
  titulaire: boolean;
  /** Comptes dont le tour vient juste après : on les prévient dès que c'est signé. */
  suite: string[];
}

/** Une heure : le temps de lire et de signer, pas celui de garder un droit retiré. */
const DUREE_JOURS = 1 / 24;

const sceller = (b: Billet) => signerLien(["visa", Buffer.from(JSON.stringify(b)).toString("base64url")], DUREE_JOURS);

function ouvrirBillet(jeton: string): Billet {
  const parties = verifierLien(jeton);
  if (!parties || parties.length !== 2 || parties[0] !== "visa") throw new Error("Cette page est ouverte depuis trop longtemps. Rechargez-la, puis signez.");
  return JSON.parse(Buffer.from(parties[1], "base64url").toString()) as Billet;
}

// ------------------------------------------------------------------ lecture

export interface PlaceASigner {
  billet: string;
  place: string;
  qualite: string;
  /** Nom de qui signe : soi, ou la personne présente. */
  nom: string;
  facon: FaconDeSigner["facon"];
  pourOrdre: string | null;
}

export interface EtatVisas {
  cases: CaseImprimee[];
  aSigner: PlaceASigner[];
  /** Mes cases dont le tour n'est pas venu : « La PDG, après La Comptable ». */
  plusTard: { qualite: string; apres: string }[];
}

/** Le circuit réglé d'un type de fiche, ou `null` : celui de départ. */
export async function circuitRegle(organizationId: string, type: TypeFiche): Promise<{ etapes: { place: string }[]; dansLOrdre: boolean } | null> {
  const [c] = await db
    .select({ etapes: circuitsSignature.etapes, dansLOrdre: circuitsSignature.dansLOrdre })
    .from(circuitsSignature)
    .where(and(eq(circuitsSignature.organizationId, organizationId), eq(circuitsSignature.type, type), isNull(circuitsSignature.deletedAt)));
  return c ?? null;
}

/** Les cases d'une fiche une fois le circuit de l'entreprise appliqué. */
export async function casesDuCircuit(organizationId: string, type: TypeFiche, base: readonly CaseVisa[]): Promise<{ cases: CaseVisa[]; dansLOrdre: boolean }> {
  const regle = await circuitRegle(organizationId, type);
  if (!regle) return { cases: [...base], dansLOrdre: true };
  const titulaires = regle.etapes.some((e) => e.place.startsWith(PLACE_POSTE)) ? await titulairesVisas(organizationId) : null;
  const cases = appliquerCircuit(base, regle.etapes, (id) => {
    const libelle = titulaires?.libelleDe(id);
    return libelle ? { place: `${PLACE_POSTE}${id}`, qualite: libelle, ...titulaires!.du(libelle) } : null;
  });
  return { cases, dansLOrdre: regle.dansLOrdre };
}

/** Une fiche, son circuit et ses signatures, avant de regarder qui la lit. */
export async function lireVisas(organizationId: string, f: FicheAViser) {
  const empreinte = empreinteFiche(f);
  const [{ cases, dansLOrdre }, lignes] = await Promise.all([
    casesDuCircuit(organizationId, f.type, f.cases),
    db
      .select({ s: signaturesFiches, recueilliePar: sql<string | null>`(select full_name from users where id = ${signaturesFiches.recueillieParUserId})` })
      .from(signaturesFiches)
      .where(and(eq(signaturesFiches.organizationId, organizationId), eq(signaturesFiches.type, f.type), eq(signaturesFiches.fiche, f.cle), isNull(signaturesFiches.retireeLe))),
  ]);
  const valables = lignes.filter(({ s }) => s.empreinte === empreinte).map(({ s }) => s);
  return { empreinte, cases, dansLOrdre, lignes, valables, signees: new Set(valables.map((s) => s.place)) };
}

/** Les cases qui se signent maintenant, le tour des précédentes étant passé. */
export const casesOuvertes = ({ cases, dansLOrdre, signees }: Pick<Awaited<ReturnType<typeof lireVisas>>, "cases" | "dansLOrdre" | "signees">): CaseVisa[] =>
  cases.filter((c) => !signees.has(c.place) && (!dansLOrdre || c.horsOrdre || casePrecedente(cases, c.place, signees) === null));

/** Les comptes titulaires d'une case. */
export const comptesDe = (c: CaseVisa): string[] => (c.comptes ?? []).filter((u): u is string => Boolean(u));

/** Les signatures d'une fiche, et celles que `qui` peut y poser. */
export async function etatVisas(organizationId: string, qui: Signataire, f: FicheAViser): Promise<EtatVisas> {
  const lu = await lireVisas(organizationId, f);
  const { empreinte, cases, dansLOrdre, lignes, valables, signees } = lu;
  // Une case signée puis sortie du circuit garde sa signature à l'impression.
  const horsCircuit = lignes.filter(({ s }) => !cases.some((c) => c.place === s.place)).map(({ s }): CaseVisa => ({ place: s.place, qualite: s.qualite, nom: s.nom }));

  const imprimees = [...cases, ...horsCircuit].map((c): CaseImprimee => {
    const ligne = lignes.find(({ s }) => s.place === c.place);
    const visa = ligne && {
      id: ligne.s.id,
      place: c.place,
      nom: ligne.s.nom,
      pourOrdre: ligne.s.pourOrdre,
      recueilliePar: ligne.recueilliePar,
      mode: ligne.s.mode as ModeTrace,
      trace: ligne.s.trace,
      signeLe: ligne.s.signeLe,
      perimee: ligne.s.empreinte !== empreinte,
      retirable: (ligne.s.userId ?? ligne.s.recueillieParUserId) === qui.userId,
    };
    return { place: c.place, qualite: c.qualite, nom: c.nom ?? null, mention: c.mention, cachet: c.cachet, date: c.date, visa: visa ?? null };
  });

  const engage = valables.some((s) => s.userId === qui.userId) || cases.some((c) => comptesDe(c).includes(qui.userId));
  const aSigner: PlaceASigner[] = [];
  const plusTard: EtatVisas["plusTard"] = [];
  for (const c of f.fermee ? [] : cases) {
    if (signees.has(c.place)) continue;
    const facons = faconsDeSigner(c, qui, engage);
    if (facons.length === 0) continue;
    const avant = dansLOrdre && !c.horsOrdre ? casePrecedente(cases, c.place, signees) : null;
    if (avant) {
      plusTard.push({ qualite: c.qualite, apres: avant.qualite });
      continue;
    }
    const deja = new Set(casesOuvertes(lu).map((x) => x.place));
    const suite = casesOuvertes({ ...lu, signees: new Set([...signees, c.place]) })
      .filter((x) => !deja.has(x.place))
      .flatMap(comptesDe);
    for (const facon of facons) {
      const nom = facon.facon === "compte" ? qui.nom : (c.nom ?? "");
      const pourOrdre = facon.facon === "compte" ? facon.pourOrdre : null;
      const billet = sceller({
        org: organizationId,
        par: qui.userId,
        type: f.type,
        fiche: f.cle,
        numero: f.numero,
        titre: f.titre.slice(0, 300),
        lien: f.lien,
        empreinte,
        place: c.place,
        qualite: c.qualite,
        nom,
        facon: facon.facon,
        pourOrdre,
        titulaire: comptesDe(c).includes(qui.userId),
        suite,
      });
      aSigner.push({ billet, place: c.place, qualite: c.qualite, nom, facon: facon.facon, pourOrdre });
    }
  }
  return { cases: imprimees, aSigner, plusTard };
}

// ----------------------------------------------------------------- écriture

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const journal = (tx: Transaction, organizationId: string, userId: string, action: string, entityId: string, after: unknown, origine: Origine) =>
  tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "signature_fiche", entityId, after, ipAddress: origine.adresseIp, userAgent: origine.appareil });

/** Pose la signature que le billet autorise. Rend l'adresse de la fiche. */
export async function signerFichePour(
  organizationId: string,
  userId: string,
  jeton: string,
  saisie: { mode: ModeTrace; signature: string; nom?: string },
  garder: boolean,
  origine: Origine,
): Promise<{ id: string; lien: string }> {
  const b = ouvrirBillet(jeton);
  if (b.org !== organizationId || b.par !== userId || !estTypeFiche(b.type)) throw new Error("Cette signature a été préparée pour un autre compte. Rechargez la page.");
  const v = verifierSaisie({ ...saisie, paraphe: null, mentions: {} }, []);
  if (!v.ok) throw new Error(v.message);
  const nom = b.nom || (saisie.nom ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (nom.length < 2) throw new Error("Écrivez le nom de la personne qui signe.");

  const posee = await db.transaction(async (tx) => {
    // Une fiche se signe case par case : deux personnes au même instant passent l'une après l'autre.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`visa:${organizationId}:${b.type}:${b.fiche}`}, 0))`);
    const posees = await tx
      .select()
      .from(signaturesFiches)
      .where(and(eq(signaturesFiches.organizationId, organizationId), eq(signaturesFiches.type, b.type), eq(signaturesFiches.fiche, b.fiche), isNull(signaturesFiches.retireeLe)));
    const valables = posees.filter((s) => s.empreinte === b.empreinte);
    if (valables.some((s) => s.place === b.place)) throw new Error(`« ${b.qualite} » a déjà signé cette fiche.`);
    if (b.facon === "compte" && !b.titulaire && valables.some((s) => s.userId === userId)) throw new Error("Vous avez déjà signé cette fiche dans une autre case.");

    const maintenant = new Date();
    const ancienne = posees.find((s) => s.place === b.place);
    if (ancienne) {
      await tx
        .update(signaturesFiches)
        .set({ retireeLe: maintenant, motifRetrait: "Fiche corrigée, signée de nouveau.", updatedAt: maintenant, version: sql`${signaturesFiches.version} + 1` })
        .where(eq(signaturesFiches.id, ancienne.id));
    }
    const id = newId();
    const surPlace = b.facon === "sur_place";
    await tx.insert(signaturesFiches).values({
      id,
      organizationId,
      type: b.type,
      fiche: b.fiche,
      numero: b.numero,
      titre: b.titre,
      lien: b.lien,
      empreinte: b.empreinte,
      place: b.place,
      qualite: b.qualite,
      nom,
      pourOrdre: b.pourOrdre,
      userId: surPlace ? null : userId,
      recueillieParUserId: surPlace ? userId : null,
      mode: v.valeur.mode,
      trace: v.valeur.signature,
      signeLe: maintenant,
      adresseIp: origine.adresseIp,
      appareil: origine.appareil?.slice(0, 300) ?? null,
    });
    // Le tracé d'un autre, recueilli sur place, ne devient jamais « ma signature ».
    if (garder && !surPlace && v.valeur.mode === "dessinee") {
      await tx
        .insert(signaturesEnregistrees)
        .values({ id: newId(), organizationId, userId, signature: v.valeur.signature })
        .onConflictDoUpdate({
          target: [signaturesEnregistrees.organizationId, signaturesEnregistrees.userId],
          set: { signature: v.valeur.signature, deletedAt: null, updatedAt: maintenant, version: sql`${signaturesEnregistrees.version} + 1` },
        });
    }
    await journal(tx, organizationId, userId, "fiche.signer", id, { type: b.type, numero: b.numero, case: b.qualite, nom, surPlace }, origine);
    return { id, lien: b.lien };
  });
  await notifier(organizationId, b.suite.filter((u) => u !== userId), {
    categorie: "signature",
    titre: `À votre tour de signer : ${TYPES_FICHE[b.type]} ${b.numero}`,
    corps: `${nom} a signé (${b.qualite}). ${b.titre}`,
    lien: b.lien,
  });
  return posee;
}

/** Retire une signature qu'on a posée ou recueillie. Elle reste au registre, avec son motif. */
export async function retirerSignaturePour(organizationId: string, userId: string, id: string, motif: string, origine: Origine): Promise<{ lien: string }> {
  return db.transaction(async (tx) => {
    const [s] = await tx
      .select()
      .from(signaturesFiches)
      .where(and(eq(signaturesFiches.organizationId, organizationId), eq(signaturesFiches.id, id)))
      .for("update");
    if (!s || s.retireeLe) throw new Error("Cette signature n'est plus sur la fiche.");
    if ((s.userId ?? s.recueillieParUserId) !== userId) throw new Error("Seul celui qui a signé peut retirer sa signature.");
    const maintenant = new Date();
    await tx
      .update(signaturesFiches)
      .set({ retireeLe: maintenant, motifRetrait: motif, updatedAt: maintenant, version: sql`${signaturesFiches.version} + 1` })
      .where(eq(signaturesFiches.id, id));
    await journal(tx, organizationId, userId, "fiche.signature.retirer", id, { type: s.type, numero: s.numero, case: s.qualite, motif }, origine);
    return { lien: s.lien };
  });
}

/** Remplace le circuit d'un type de fiche ; `etapes` nul le rend à son ordre de départ. */
export async function reglerCircuitPour(organizationId: string, userId: string, c: { type: TypeFiche; etapes: { place: string }[] | null; dansLOrdre: boolean }, origine: Origine): Promise<void> {
  const titulaires = await titulairesVisas(organizationId);
  const connue = (place: string) => (place.startsWith(PLACE_POSTE) ? titulaires.libelleDe(place.slice(PLACE_POSTE.length)) !== null : CIRCUITS_DEPART[c.type].some((d) => d.place === place));
  const etapes = c.etapes?.map(({ place }) => ({ place })) ?? null;
  if (etapes && (new Set(etapes.map((e) => e.place)).size !== etapes.length || !etapes.every((e) => connue(e.place)))) throw new Error("Ce circuit contient une étape inconnue ou en double. Rechargez la page.");
  await db.transaction(async (tx) => {
    const maintenant = new Date();
    const valeurs = { dansLOrdre: c.dansLOrdre, regleParUserId: userId, deletedAt: etapes ? null : maintenant, ...(etapes ? { etapes } : {}) };
    const [ligne] = await tx
      .insert(circuitsSignature)
      .values({ id: newId(), organizationId, type: c.type, etapes: etapes ?? [], ...valeurs })
      .onConflictDoUpdate({ target: [circuitsSignature.organizationId, circuitsSignature.type], set: { ...valeurs, updatedAt: maintenant, version: sql`${circuitsSignature.version} + 1` } })
      .returning({ id: circuitsSignature.id });
    await journal(tx, organizationId, userId, "fiche.circuit", ligne.id, { type: c.type, etapes: etapes?.map((e) => e.place) ?? "départ", dansLOrdre: c.dansLOrdre }, origine);
  });
}

/** Les circuits réglés, par type de fiche. */
export async function circuitsRegles(organizationId: string): Promise<Map<TypeFiche, { etapes: { place: string }[]; dansLOrdre: boolean }>> {
  const lignes = await db.select().from(circuitsSignature).where(and(eq(circuitsSignature.organizationId, organizationId), isNull(circuitsSignature.deletedAt)));
  return new Map(lignes.flatMap((l) => (estTypeFiche(l.type) ? [[l.type, { etapes: l.etapes, dansLOrdre: l.dansLOrdre }] as const] : [])));
}
