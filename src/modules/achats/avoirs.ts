import "server-only";

import { and, asc, eq, inArray, isNotNull, isNull, like, sql } from "drizzle-orm";

import { contrepasser } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { lettrerPiecesSoldees } from "@/modules/comptabilite/lettrage-auto";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";

import { ecritureFactureFournisseur, lignesAvoirFournisseur } from "./calcul";
import { compteAuxiliaire, factureVerrouillee, journaliser, lireEcriture, passer, reglementsActifs, type ActeurFacture } from "./correction-factures";
import { avoirsFournisseur, facturesFournisseur, lignesFactureFournisseur } from "./schema";

/**
 * Avoir d'un fournisseur sur une facture : 401 au débit, achats et TVA
 * récupérable au crédit, pour la part reprise. Il se saisit en MONTANT hors
 * taxes par ligne, tel que le papier du fournisseur le dit : remise obtenue
 * et marchandise rendue y passent pareil.
 *
 * Il ne dépasse pas le reste dû (l'argent déjà versé se réclame, il ne
 * s'efface pas) et ne touche pas au stock : la marchandise rendue sort par
 * un mouvement de stock.
 */

const ARRONDI = 2;

const enVigueur = (tx: Transaction, factureId: string) =>
  tx
    .select()
    .from(avoirsFournisseur)
    .where(and(eq(avoirsFournisseur.factureId, factureId), isNull(avoirsFournisseur.annuleLe), isNull(avoirsFournisseur.deletedAt)));

/** Refait ce que la facture porte d'avoirs, depuis ceux en vigueur ; se lettre si plus rien n'est dû. */
async function recalculer(tx: Transaction, organizationId: string, factureId: string): Promise<number> {
  const f = await factureVerrouillee(tx, organizationId, factureId);
  const avoirs = await enVigueur(tx, factureId);
  const du = f.totalTtc - (await reglementsActifs(tx, factureId)).reduce((s, r) => s + r.montant, 0);
  const ttc = Math.min(du, avoirs.reduce((s, a) => s + a.totalTtc, 0));
  const ht = Math.min(f.totalHt, avoirs.reduce((s, a) => s + a.totalHt, 0));
  await tx
    .update(facturesFournisseur)
    .set({ avoirs: ttc, avoirsHt: ht, updatedAt: new Date(), version: sql`${facturesFournisseur.version} + 1` })
    .where(eq(facturesFournisseur.id, factureId));
  if (du - ttc === 0) await lettrerPiecesSoldees(tx, organizationId, [factureId], await compteAuxiliaire(tx, organizationId, f.fournisseurId), "401");
  return du - ttc;
}

export interface NouvelAvoirFournisseur {
  referenceFournisseur: string;
  dateAvoir: string;
  motif: string;
  lignes: { ordre: number; montantHt: number }[];
}

export async function enregistrerAvoirFournisseurDans(
  tx: Transaction,
  organizationId: string,
  factureId: string,
  a: NouvelAvoirFournisseur,
  acteur: ActeurFacture,
): Promise<{ numero: string; facture: string; montant: number; reste: number; ecriture: string }> {
  if (!acteur.saisit && !acteur.administre) throw new Error("Droit insuffisant pour enregistrer un avoir.");
  const reference = a.referenceFournisseur.trim();
  const motif = a.motif.trim().slice(0, 300);
  if (!reference) throw new Error("Indiquez le numéro de l'avoir du fournisseur.");
  if (motif.length < 3) throw new Error("Indiquez le motif de l'avoir.");
  const f = await factureVerrouillee(tx, organizationId, factureId);
  if (f.statut === "annulee") throw new Error(`${f.numero} est annulée : elle ne reçoit plus d'avoir.`);
  if (a.dateAvoir < f.dateFacture) throw new Error("L'avoir ne peut pas précéder sa facture.");
  const precedents = await enVigueur(tx, factureId);
  // Le même papier saisi deux fois effacerait deux fois la dette.
  if (precedents.some((p) => p.referenceFournisseur.toLowerCase() === reference.toLowerCase())) throw new Error(`L'avoir ${reference} est déjà enregistré sur ${f.numero}.`);
  const deja = new Map<number, number>();
  for (const p of precedents) for (const l of p.lignes) deja.set(l.ordre, (deja.get(l.ordre) ?? 0) + l.montantHt);

  const origine = await tx.select().from(lignesFactureFournisseur).where(eq(lignesFactureFournisseur.factureId, factureId)).orderBy(asc(lignesFactureFournisseur.ordre));
  const lignes = lignesAvoirFournisseur(origine, deja, a.lignes);

  const annee = a.dateAvoir.slice(0, 4);
  const numero = await prochainNumero(tx, organizationId, { cle: "avoir_fournisseur", prefix: `AVF-${annee}-`, padding: 5, periode: annee });
  const achat = ecritureFactureFournisseur({
    numero,
    date: a.dateAvoir,
    fournisseur: `${f.fournisseurNom} (${reference})`,
    compteAuxiliaire: await compteAuxiliaire(tx, organizationId, f.fournisseurId),
    lignes: lignes.map((l) => ({ designation: l.designation, quantite: 1000, prixUnitaireHt: l.montantHt, tauxTva: l.tauxTva, compteAchat: l.compteAchat })),
  });
  const totalTtc = achat.lignes.find((l) => l.compte === "401")!.credit;
  const totalTva = achat.lignes.find((l) => l.compte === "4451")?.debit ?? 0;
  const resteAvant = f.totalTtc - f.avoirs - (await reglementsActifs(tx, factureId)).reduce((s, r) => s + r.montant, 0);
  if (totalTtc > resteAvant + ARRONDI) {
    throw new Error(`L'avoir (${totalTtc.toLocaleString("fr-FR")}) dépasse le reste dû (${Math.max(0, resteAvant).toLocaleString("fr-FR")}) : cette part est déjà payée, réclamez-la au fournisseur.`);
  }
  const ecriture = await passer(tx, organizationId, acteur.userId, factureId, contrepasser(achat, numero, `Avoir ${reference} de ${f.fournisseurNom} sur ${f.numero} — ${motif}`));
  await tx.insert(avoirsFournisseur).values({
    id: newId(),
    organizationId,
    numero,
    factureId,
    referenceFournisseur: reference,
    dateAvoir: a.dateAvoir,
    motif,
    lignes,
    totalHt: totalTtc - totalTva,
    totalTva,
    totalTtc,
    ecriture,
    userId: acteur.userId,
  });
  const reste = await recalculer(tx, organizationId, factureId);
  await journaliser(tx, organizationId, acteur.userId, "facture_fournisseur.avoir", factureId, { reste: resteAvant }, { numero: f.numero, avoir: numero, reference, montant: totalTtc, motif, ecriture, reste });
  return { numero, facture: f.numero, montant: totalTtc, reste, ecriture };
}

/** Annule un avoir enregistré par erreur : écriture contrepassée, datée du jour, la dette revient. */
export async function annulerAvoirFournisseurDans(tx: Transaction, organizationId: string, id: string, motifSaisi: string, acteur: ActeurFacture): Promise<{ numero: string; facture: string; reste: number }> {
  if (!acteur.administre) throw new Error("Seul qui administre les factures fournisseurs annule un avoir.");
  const motif = motifSaisi.trim().slice(0, 300);
  if (motif.length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const [a] = await tx
    .select()
    .from(avoirsFournisseur)
    .where(and(eq(avoirsFournisseur.id, id), eq(avoirsFournisseur.organizationId, organizationId), isNull(avoirsFournisseur.deletedAt)))
    .for("update");
  if (!a) throw new Error("Avoir introuvable.");
  if (a.annuleLe) throw new Error(`${a.numero} est déjà annulé.`);
  const f = await factureVerrouillee(tx, organizationId, a.factureId);

  // La facture se rouvre : le lettrage qui la soldait est défait avant de passer la contre-passation.
  const codes = await tx
    .selectDistinct({ code: lignesEcriture.lettrage })
    .from(lignesEcriture)
    .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
    .where(and(eq(lignesEcriture.organizationId, organizationId), eq(ecritures.pieceId, f.id), like(lignesEcriture.compte, "401%"), isNotNull(lignesEcriture.lettrage)));
  const liste = codes.flatMap((c) => (c.code ? [c.code] : []));
  if (liste.length > 0) await tx.update(lignesEcriture).set({ lettrage: null }).where(and(eq(lignesEcriture.organizationId, organizationId), inArray(lignesEcriture.lettrage, liste)));

  const origine = await lireEcriture(tx, organizationId, a.ecriture, f.id);
  const ecriture = await passer(tx, organizationId, acteur.userId, f.id, contrepasser(origine, `${a.numero}-A`, `Annulation de l'avoir ${a.numero} — ${motif}`, new Date().toISOString().slice(0, 10)));
  await tx
    .update(avoirsFournisseur)
    .set({ annuleLe: new Date(), motifAnnulation: motif, updatedAt: new Date(), version: sql`${avoirsFournisseur.version} + 1` })
    .where(eq(avoirsFournisseur.id, id));
  const reste = await recalculer(tx, organizationId, f.id);
  await journaliser(tx, organizationId, acteur.userId, "facture_fournisseur.avoir_annuler", f.id, { avoir: a.numero, montant: a.totalTtc }, { motif, ecriture, reste });
  return { numero: a.numero, facture: f.numero, reste };
}
