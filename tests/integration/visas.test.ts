import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { lireFiltresListe } from "@/lib/recherche";
import { notifications } from "@/modules/communication/schema";
import { fichesASigner, rappelerFichesPour } from "@/modules/documents/visas/attente";
import { etatVisas, reglerCircuitPour, retirerSignaturePour, signerFichePour } from "@/modules/documents/visas/donnees";
import { ficheBonCaisse, ficheEvaluation } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { lireRegistre } from "@/modules/documents/visas/registre";
import { employees, postes } from "@/modules/personnes/schema";
import type { EvaluationComplete } from "@/modules/taches/evaluations";
import { creerCompteDans, deciderBonDans, demanderBonDans } from "@/modules/tresorerie/creation";
import { modifierBonDans } from "@/modules/tresorerie/correction-bons";
import { bonCaisse } from "@/modules/tresorerie/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let proprietaire: string;
let caisse: string;
type Personne = { userId: string; employeeId: string; nom: string };
let comptable: Personne;
let pdg: Personne;
let koffi: Personne;
let intrus: Personne;

const TRACE = "M100 300 L150 250 L200 220 L260 240 L300 300 L340 260 L380 200 M420 310 L470 280 L520 260";
const origine = { adresseIp: "196.0.0.1", appareil: "Chrome Android" };
const saisie = { mode: "dessinee" as const, signature: TRACE };

async function personne(nom: string, poste: string, superieurId: string | null = null): Promise<Personne> {
  const userId = newId();
  const employeeId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  await db.insert(employees).values({ id: employeeId, organizationId: org, matricule: `S${employeeId.slice(-6)}`, nom, poste, debut: "2024-01-01", userId, superieurId });
  return { userId, employeeId, nom };
}

const comme = (p: Personne, ...droits: string[]) => ({ userId: p.userId, nom: p.nom, droits: new Set(droits) });

async function bonApprouve(montant = 25_000): Promise<string> {
  const b = { caisseId: caisse, nature: "carburant" as const, montant, beneficiaire: koffi.nom, motif: "Transport du matériel" };
  const { id } = await db.transaction((tx) => demanderBonDans(tx, org, b, koffi.userId));
  await db.transaction((tx) => deciderBonDans(tx, org, id, { approuve: true }, { userId: proprietaire, estProprietaire: true }));
  return id;
}
const fiche = async (id: string) => ficheBonCaisse(await titulairesVisas(org), (await bonCaisse(org, org, true, id))!);
const etat = async (id: string, p: Personne, ...droits: string[]) => etatVisas(org, comme(p, ...droits), await fiche(id));
async function signer(id: string, p: Personne, ...droits: string[]) {
  const [place] = (await etat(id, p, ...droits)).aSigner;
  return signerFichePour(org, p.userId, place.billet, saisie, false, origine);
}
const registre = (p: Personne, tout: boolean, q = "") => lireRegistre(org, p.userId, tout, lireFiltresListe({ q }), null);

beforeAll(async () => {
  process.env.AUTH_SECRET ??= "secret-d-essai-de-trente-deux-caracteres";
  process.env.DATABASE_URL ??= "postgres://essai";
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: proprietaire } = await semerEntreprise(db));
  pdg = await personne("Mariam Diallo", "PDG");
  comptable = await personne("Awa Koné", "Comptable");
  koffi = await personne("Koffi Yao", "Maçon", comptable.employeeId);
  intrus = await personne("Intrus", "Gardien");
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse", nature: "caisse", compte: "571", seuilAlerte: 0 }, proprietaire)));
});
afterAll(async () => fermer());

describe("signer un bon de caisse", () => {
  it("suit la hiérarchie : la comptable, puis la PDG, qui l'apprend", async () => {
    const id = await bonApprouve();
    expect((await etat(id, intrus)).aSigner).toEqual([]);
    const attente = await etat(id, pdg);
    expect(attente.aSigner).toEqual([]);
    expect(attente.plusTard).toEqual([{ qualite: "La PDG", apres: "La Comptable" }]);

    await signer(id, comptable);
    const [avis] = await db.select().from(notifications).where(and(eq(notifications.organizationId, org), eq(notifications.userId, pdg.userId)));
    expect(avis).toMatchObject({ categorie: "signature", lien: `/tresorerie/caisse/bons/${id}` });

    await signer(id, pdg);
    const { cases, aSigner } = await etat(id, pdg);
    expect(cases.filter((c) => c.visa).map((c) => [c.place, c.visa!.nom])).toEqual([
      ["comptable", "Awa Koné"],
      ["pdg", "Mariam Diallo"],
    ]);
    expect(aSigner).toEqual([]);
  });

  it("laisse le bénéficiaire acquitter hors tour, et le caissier recueillir sa signature", async () => {
    const id = await bonApprouve();
    const { aSigner } = await etat(id, intrus, "tresorerie.caisse.tenir");
    expect(aSigner).toMatchObject([{ place: "beneficiaire", facon: "sur_place", nom: "Koffi Yao" }]);
    await signerFichePour(org, intrus.userId, aSigner[0].billet, saisie, true, origine);
    const visa = (await etat(id, intrus)).cases.find((c) => c.place === "beneficiaire")!.visa!;
    expect(visa).toMatchObject({ nom: "Koffi Yao", recueilliePar: "Intrus", retirable: true });
  });

  it("refuse le billet d'un autre compte, une case déjà signée, un jeton altéré", async () => {
    const id = await bonApprouve();
    const [place] = (await etat(id, comptable)).aSigner;
    await expect(signerFichePour(org, intrus.userId, place.billet, saisie, false, origine)).rejects.toThrow(/autre compte/);
    await expect(signerFichePour(org, comptable.userId, `${place.billet}x`, saisie, false, origine)).rejects.toThrow(/Rechargez/);
    await signerFichePour(org, comptable.userId, place.billet, saisie, false, origine);
    await expect(signerFichePour(org, comptable.userId, place.billet, saisie, false, origine)).rejects.toThrow(/déjà signé/);
  });

  it("fait tomber la signature quand le montant change, et la redemande", async () => {
    const id = await bonApprouve();
    await signer(id, comptable);
    const b = { caisseId: caisse, nature: "carburant" as const, montant: 90_000, beneficiaire: koffi.nom, motif: "Transport du matériel" };
    await db.transaction((tx) => modifierBonDans(tx, org, id, b, { userId: proprietaire, approuve: true, estProprietaire: true }));
    const apres = await etat(id, comptable);
    expect(apres.cases[0].visa?.perimee).toBe(true);
    expect(apres.aSigner.map((a) => a.place)).toEqual(["comptable"]);
    await signer(id, comptable);
    expect((await etat(id, comptable)).cases[0].visa?.perimee).toBe(false);
  });

  it("se retire par son seul auteur, avec un motif, et reste au registre", async () => {
    const id = await bonApprouve();
    const { id: visa } = await signer(id, comptable);
    await expect(retirerSignaturePour(org, pdg.userId, visa, "Erreur", origine)).rejects.toThrow(/Seul celui/);
    await retirerSignaturePour(org, comptable.userId, visa, "Mauvais bon", origine);
    expect((await etat(id, comptable)).cases[0].visa).toBeNull();
    const signatures = (await registre(comptable, true)).documents.flatMap((d) => d.signatures);
    expect(signatures.find((s) => s.id === visa)).toMatchObject({ motifRetrait: "Mauvais bon" });
  });
});

describe("circuit réglé", () => {
  it("change l'ordre, ajoute un poste, puis revient au départ", async () => {
    const id = await bonApprouve();
    const posteId = newId();
    await db.insert(postes).values({ id: posteId, organizationId: org, libelle: "Gardien" });
    await reglerCircuitPour(org, proprietaire, { type: "bon_caisse", etapes: [{ place: `poste:${posteId}` }, { place: "pdg" }], dansLOrdre: true }, origine);
    // `titulairesVisas` est mémorisé par requête ; hors de React, il relit la base.
    expect((await etat(id, intrus)).aSigner.map((a) => a.qualite)).toEqual(["Gardien"]);
    expect((await etat(id, pdg)).plusTard).toHaveLength(1);
    await expect(reglerCircuitPour(org, proprietaire, { type: "bon_caisse", etapes: [{ place: "inconnue" }], dansLOrdre: true }, origine)).rejects.toThrow(/inconnue/);
    await reglerCircuitPour(org, proprietaire, { type: "bon_caisse", etapes: null, dansLOrdre: true }, origine);
    expect((await etat(id, comptable)).cases.map((c) => c.place)).toEqual(["comptable", "pdg", "beneficiaire"]);
  });
});

describe("évaluation", () => {
  it("le responsable vient de l'organigramme", async () => {
    const e = { evaluation: { id: newId(), numero: "EVA-1", statut: "publiee", periodeDebut: "2026-12-01", periodeFin: "2026-12-31", employeeId: koffi.employeeId, userId: koffi.userId }, nom: koffi.nom } as unknown as EvaluationComplete;
    const f = ficheEvaluation(await titulairesVisas(org), e);
    expect(f.cases.map((c) => [c.place, c.nom])).toEqual([
      ["collaborateur", "Koffi Yao"],
      ["responsable", "Awa Koné"],
      ["pdg", "Mariam Diallo"],
    ]);
  });
});

describe("à signer et rappels", () => {
  it("réclame la fiche à celui dont c'est le tour, une fois, sans répéter", async () => {
    const id = await bonApprouve(12_345);
    const mien = (l: { lien: string }) => l.lien.endsWith(id);
    expect((await fichesASigner(org, comme(comptable))).some(mien)).toBe(true);
    expect((await fichesASigner(org, comme(pdg))).some(mien)).toBe(false);
    expect(await rappelerFichesPour(org)).toBeGreaterThan(0);
    expect(await rappelerFichesPour(org)).toBe(0);
    await signer(id, comptable);
    expect((await fichesASigner(org, comme(comptable))).some(mien)).toBe(false);
    expect((await fichesASigner(org, comme(pdg))).some(mien)).toBe(true);
  });
});

describe("registre", () => {
  it("montre tout à qui le tient, à chacun les siennes, et retrouve un signataire", async () => {
    const complet = await registre(comptable, true);
    const sien = await lireRegistre(org, intrus.userId, false, lireFiltresListe({}), null);
    expect(complet.documents.length).toBeGreaterThan(sien.documents.length);
    expect(sien.documents.flatMap((d) => d.signatures).every((s) => s.recueilliePar === "Intrus")).toBe(true);
    const trouve = await registre(comptable, true, "mariam");
    expect(trouve.documents[0].signatures.map((s) => s.nom)).toContain("Awa Koné");
    expect((await lireRegistre(org, comptable.userId, true, lireFiltresListe({ au: "2020-01-01" }), null)).documents).toEqual([]);
    expect((await lireRegistre(org, comptable.userId, true, lireFiltresListe({}), "pv")).documents).toEqual([]);
  });
});
