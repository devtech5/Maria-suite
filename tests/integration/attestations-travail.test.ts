import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerAttestationPour, delivrerAttestationPour, listerAttestations } from "@/modules/personnes/attestations-donnees";
import { creerSalariePour } from "@/modules/personnes/creation";
import { attestationsTravail, employees } from "@/modules/personnes/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
});
afterAll(async () => fermer());

describe("attestations de travail en base", () => {
  it("numérote sans trou, fige la fiche et s'annule sans disparaître", async () => {
    const { id: employeeId } = await creerSalariePour(org, { nom: "DIARRA Sékou", poste: "Magasinier", contrat: "cdi", debut: "2025-09-01", salaireBase: 210_000, civilite: "M" }, user);

    const premiere = await delivrerAttestationPour(org, user, { employeeId, signataireNom: "Koffi Bernard", signataireQualite: "Gérant" });
    const seconde = await delivrerAttestationPour(org, user, { employeeId, signataireNom: "Koffi Bernard", signataireQualite: "Gérant" });
    const annee = new Date().getFullYear();
    expect(premiere.numero).toBe(`ATT-${annee}-00001`);
    expect(seconde.numero).toBe(`ATT-${annee}-00002`);

    // La fiche change ensuite : l'attestation garde ce qu'elle a attesté.
    await db.update(employees).set({ poste: "Chef magasinier" }).where(eq(employees.id, employeeId));
    const [figee] = await db.select().from(attestationsTravail).where(eq(attestationsTravail.id, premiere.id));
    expect(figee.poste).toBe("Magasinier");
    expect(figee.signataireQualite).toBe("Gérant");

    await expect(annulerAttestationPour(org, user, premiere.id, " ")).rejects.toThrow(/motif/);
    await annulerAttestationPour(org, user, premiere.id, "Erreur de signataire");
    await expect(annulerAttestationPour(org, user, premiere.id, "encore")).rejects.toThrow(/déjà annulée/);
    const liste = await listerAttestations(org);
    expect(liste).toHaveLength(2);
    expect(liste.find((a) => a.id === premiere.id)?.annuleLe).not.toBeNull();
  });

  it("refuse un collaborateur parti et un signataire manquant", async () => {
    const { id: employeeId } = await creerSalariePour(org, { nom: "YAO Prince", poste: "Stagiaire", contrat: "cdi", debut: "2025-01-01", salaireBase: 75_000 }, user);
    await expect(delivrerAttestationPour(org, user, { employeeId, signataireNom: "", signataireQualite: "Gérant" })).rejects.toThrow(/qui signe/);
    await db.update(employees).set({ actif: false }).where(eq(employees.id, employeeId));
    await expect(delivrerAttestationPour(org, user, { employeeId, signataireNom: "K", signataireQualite: "Gérant" })).rejects.toThrow(/plus en poste/);
  });

  it("n'atteint pas le collaborateur d'une autre entreprise", async () => {
    const autre = await semerEntreprise(db, "Autre entreprise");
    const { id: employeeId } = await creerSalariePour(autre.organizationId, { nom: "KONAN Michel", poste: "Livreur", contrat: "cdi", debut: "2025-01-01", salaireBase: 155_000 }, autre.userId);
    await expect(delivrerAttestationPour(org, user, { employeeId, signataireNom: "K", signataireQualite: "Gérant" })).rejects.toThrow(/inconnu/);
  });
});
