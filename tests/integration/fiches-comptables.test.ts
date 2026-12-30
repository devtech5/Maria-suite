import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { caissesEspeces, depensesDeLaPeriode, operationsDeCaisse } from "@/modules/comptabilite/fiches";
import { avecSolde, bornesFiches, emploiDesSorties, totalDepenses } from "@/modules/comptabilite/fiches-regles";
import { RAPPORTS_COMPTABILITE } from "@/modules/comptabilite/rapports";
import { approuverDepenseDans, demanderDepenseDans, payerDepenseDans } from "@/modules/projets/creation";
import { modifierBonDans } from "@/modules/tresorerie/correction-bons";
import { arreterCaisseDans, creerCompteDans, decaisserBonPour, deciderBonDans, demanderBonDans, envoyerVirementDans, regulariserAvanceDans, remettreAvanceDans, soldeDuCompte, type NouveauBon } from "@/modules/tresorerie/creation";
import { annulerMouvementDans, enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";
import { avancesTresorerie, mouvementsTresorerie } from "@/modules/tresorerie/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let pdg: string;
let demandeur: string;
let caisse: string;
let wave: string;

const aujourdhui = new Date().toISOString().slice(0, 10);
const { du, au } = bornesFiches(Number(aujourdhui.slice(0, 4)), null);

const fiches = async () => {
  const [depenses, f] = await Promise.all([depensesDeLaPeriode(org, du, au), operationsDeCaisse(org, await caissesEspeces(org), du, au)]);
  return { depenses, ...f };
};
async function bonDecaisse(bon: Partial<NouveauBon>) {
  const { id } = await db.transaction((tx) => demanderBonDans(tx, org, { caisseId: caisse, nature: "divers", montant: 10_000, beneficiaire: "Mariam Exemple", motif: "Achat d'eau", ...bon }, demandeur));
  await db.transaction((tx) => deciderBonDans(tx, org, id, { approuve: true }, { userId: pdg, estProprietaire: false }));
  await decaisserBonPour(org, id, null, pdg);
  return id;
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: pdg } = await semerEntreprise(db));
  demandeur = newId();
  await db.insert(users).values({ id: demandeur, email: `${demandeur}@exemple.test`, fullName: "Paul Exemple" });
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, pdg)));
  ({ id: wave } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Portefeuille", nature: "mobile_money", compte: "5521", etablissement: "Wave", seuilAlerte: 0 }, pdg)));
  for (const compteId of [caisse, wave]) await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId, nature: "apport", montant: 1_000_000, date: aujourdhui }, pdg));
});
afterAll(async () => fermer());

describe("fiches de dépenses et de caisse", () => {
  it("un apport entre en caisse sans être une dépense ; un bon décaissé figure aux deux fiches", async () => {
    await bonDecaisse({});
    const { depenses, lignes } = await fiches();
    expect(depenses).toMatchObject([{ nature: "Achat d'eau", montant: 10_000, mode: "Espèces", especes: true, preuve: false, beneficiaire: "Mariam Exemple" }]);
    expect(lignes.map((l) => [l.entree, l.sortie, l.depense])).toEqual([[1_000_000, 0, false], [0, 10_000, true]]);
  });

  it("une dépense payée par Wave est une dépense, pas une sortie de caisse", async () => {
    const { id } = await db.transaction((tx) => demanderDepenseDans(tx, org, { objet: "Achat d'ordinateur", categorie: "divers", montant: 400_000, tauxTva: 1800, fournisseurLibelle: "Techno Exemple" }, demandeur));
    await db.transaction((tx) => approuverDepenseDans(tx, org, id, { userId: pdg, estProprietaire: false }));
    await db.transaction((tx) => payerDepenseDans(tx, org, id, { moyen: "mobile_money", compteTresorerieId: wave }, pdg));
    const { depenses, lignes } = await fiches();
    // Le montant payé, TVA comprise.
    expect(depenses.at(-1)).toMatchObject({ nature: "Achat d'ordinateur", montant: 400_000, mode: "Wave", piece: "Techno Exemple", beneficiaire: "Paul Exemple" });
    expect(lignes).toHaveLength(2);
  });

  it("une avance sort de la caisse à la remise et devient dépense à la justification, reliquat exclu", async () => {
    const { numero } = await db.transaction((tx) => remettreAvanceDans(tx, org, { caisseId: caisse, beneficiaire: "Mariam Exemple", montant: 80_000, motif: "Mission" }, pdg));
    const avance = (await db.select().from(avancesTresorerie)).find((a) => a.numero === numero)!;
    expect(totalDepenses((await fiches()).depenses)).toBe(410_000);
    await db.transaction((tx) => regulariserAvanceDans(tx, org, avance.id, { type: "justification", montant: 30_000, nature: "carburant", libelle: "Plein du véhicule" }, pdg));
    await db.transaction((tx) => regulariserAvanceDans(tx, org, avance.id, { type: "remboursement", montant: 50_000, caisseId: caisse }, pdg));
    const { depenses, lignes } = await fiches();
    expect(depenses.at(-1)).toMatchObject({ nature: "Plein du véhicule", montant: 30_000, mode: "Avance", especes: false });
    expect(totalDepenses(depenses)).toBe(440_000);
    expect(lignes.slice(-2).map((l) => [l.entree, l.sortie, l.depense])).toEqual([[0, 80_000, false], [50_000, 0, false]]);
  });

  it("un virement interne ne compte que ses frais ; un manquant de caisse n'est pas une dépense", async () => {
    await db.transaction((tx) => envoyerVirementDans(tx, org, { sourceId: caisse, destinationId: wave, montant: 100_000, frais: 500, date: aujourdhui, recuImmediat: true }, pdg));
    await db.transaction(async (tx) => arreterCaisseDans(tx, org, { compteId: caisse, compte: (await soldeDuCompte(tx, org, "571")) - 1_000 }, pdg));
    const { depenses, lignes } = await fiches();
    expect(totalDepenses(depenses)).toBe(440_500);
    expect(emploiDesSorties(lignes).autres).toBe(80_000 + 1_000);
  });

  it("une correction garde une ligne de dépense ; la caisse montre tout et retombe sur son solde", async () => {
    const id = await bonDecaisse({ montant: 20_000, motif: "Abonnement internet" });
    await db.transaction((tx) => modifierBonDans(tx, org, id, { caisseId: caisse, nature: "telecom", montant: 30_100, beneficiaire: "Paul Exemple", motif: "Abonnement internet" }, { userId: pdg, approuve: true, estProprietaire: false }));
    await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "autre_sortie", montant: 7_000, date: aujourdhui, libelle: "Erreur" }, pdg));
    const erreur = (await db.select().from(mouvementsTresorerie)).find((m) => m.nature === "autre_sortie")!;
    expect(totalDepenses((await fiches()).depenses)).toBe(440_500 + 30_100 + 7_000);
    await db.transaction((tx) => annulerMouvementDans(tx, org, erreur.id, "Saisi deux fois", pdg));
    const { depenses, ouverture, lignes } = await fiches();
    expect(depenses.filter((d) => d.nature === "Abonnement internet")).toMatchObject([{ montant: 30_100, beneficiaire: "Paul Exemple" }]);
    expect(totalDepenses(depenses)).toBe(440_500 + 30_100);
    expect(avecSolde(ouverture, lignes).at(-1)!.solde).toBe(await soldeDuCompte(db, org, "571"));
  });

  it("s'exportent, et une autre entreprise n'y voit rien", async () => {
    const executer = async (cle: string, o: string) => (await RAPPORTS_COMPTABILITE.find((r) => r.cle === cle)!.executer(o, { du, au })).lignes;
    expect((await executer("fiche-de-depenses", org)).length).toBeGreaterThan(3);
    expect((await executer("fiche-de-caisse", org)).length).toBeGreaterThan(3);
    expect(await executer("fiche-de-depenses", newId())).toEqual([]);
    expect(await executer("fiche-de-caisse", newId())).toEqual([]);
  });
});
