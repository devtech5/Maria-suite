import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { attributionsPerdiem, bonsCaisse, comptesTresorerie, employees, memberships, notifications, plafondsApprobation, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { ficheOrdreMission } from "@/modules/documents/visas/fiches";
import { agirSurOrdrePour, choisirDepartementsPour, creerOrdrePour, departementEmetteur, modifierOrdrePour, ordreComplet, ordresDe, supprimerOrdrePour } from "@/modules/ordres-mission/ordres";
import type { ActeurOrdre, ActionOrdre, SaisieOrdre } from "@/modules/ordres-mission/regles";
import { ajouterBaremePour, modifierBaremePour } from "@/modules/perdiem/requetes";
import { periodesDeduites } from "@/modules/planning/requetes";
import { CATEGORIES_VALIDATION } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let agent: ActeurOrdre;
let assistante: ActeurOrdre;
let pdg: ActeurOrdre;
let comptable: ActeurOrdre;
let bareme: string;
let caisse: string;
const fiches: Record<string, string> = {};
const [btp, daf] = [newId(), newId()];

async function compte(nom: string, cleRole: string, serviceId: string, plus: Partial<ActeurOrdre> = {}): Promise<ActeurOrdre> {
  const [userId, roleId, fiche] = [newId(), newId(), newId()];
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: cleRole, name: nom, isSystem: true });
  await db.insert(memberships).values({ organizationId: org, userId, roleId, status: "actif" });
  await db.insert(employees).values({ id: fiche, organizationId: org, matricule: nom, nom, poste: nom, debut: "2025-01-01", service: serviceId === btp ? "Pôle BTP" : "Administration et finances", userId });
  fiches[nom] = fiche;
  const d = await departementEmetteur(org, userId);
  return { userId, estProprietaire: false, dirigeant: false, serviceId: d!.id, serviceEmetteur: d!.emetteur, reviser: false, valider: false, regler: false, ...plus };
}

const saisie = (plus: Partial<SaisieOrdre> = {}): SaisieOrdre => ({
  objet: "Visite du site",
  destination: "Bouaké",
  depart: "2027-01-11",
  retour: "2027-01-13",
  transport: "vehicule_service",
  transportPrecision: null,
  hebergement: null,
  instructions: null,
  baremeId: bareme,
  missionnaires: [fiches.Agent, fiches.Assistante],
  frais: [{ libelle: "Carburant", montant: 45_000 }],
  ...plus,
});
const lire = async (id: string) => (await ordreComplet(org, id))!;
const agir = async (a: ActeurOrdre, id: string, action: ActionOrdre, options: { commentaire?: string; caisseId?: string } = {}) => agirSurOrdrePour(org, a, id, (await lire(id)).ordre.version, action, options);
const titres = async (a: ActeurOrdre) => (await db.select().from(notifications).where(and(eq(notifications.userId, a.userId), eq(notifications.categorie, "ordre_mission")))).map((n) => n.titre);
const soumettre = async (s: SaisieOrdre) => {
  const { id } = await creerOrdrePour(org, agent, btp, s);
  await agir(agent, id, "soumettre");
  return id;
};

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  await db.insert(services).values([
    { id: btp, organizationId: org, code: "PBTP", libelle: "Pôle BTP" },
    { id: daf, organizationId: org, code: "DAF", libelle: "Administration et finances", ordresMission: false },
  ]);
  agent = await compte("Agent", "collaborateur", btp);
  assistante = await compte("Assistante", "secretaire", daf, { reviser: true });
  pdg = await compte("PDG", "responsable_informatique", daf, { dirigeant: true, reviser: true, valider: true });
  comptable = await compte("Comptable", "comptable", daf, { regler: true });
  ({ id: bareme } = await ajouterBaremePour(org, comptable.userId, { libelle: "Intérieur du pays", montantJournalier: 15_000 }));
  caisse = newId();
  await db.insert(comptesTresorerie).values({ id: caisse, organizationId: org, nom: "Caisse principale", nature: "caisse", compte: "5711" });
});
afterAll(async () => fermer());

describe("ordre de mission", () => {
  it("va du département à la comptabilité, corrigé en route, et ouvre ses pièces à payer", async () => {
    await expect(creerOrdrePour(org, comptable, daf, saisie())).rejects.toThrow(/n'émettez pas/);
    await expect(creerOrdrePour(org, assistante, daf, saisie())).rejects.toThrow(/n'émet pas/);
    const { id } = await creerOrdrePour(org, agent, btp, saisie({ missionnaires: [fiches.Agent] }));
    expect((await lire(id)).ordre).toMatchObject({ numero: null, totalPerdiem: 45_000, totalFrais: 45_000, total: 90_000 });
    expect(await ordresDe(org, comptable)).toEqual([]);

    await agir(agent, id, "soumettre");
    expect((await lire(id)).ordre.numero).toMatch(/^OM-\d{4}-00001$/);
    await expect(agir(agent, id, "valider")).rejects.toThrow(/pas ouverte/);
    // La PDG a ici le rôle qui détient tous les droits : elle est prévenue à chaque étape.
    expect(await titres(pdg)).toEqual([expect.stringMatching(/à réviser$/)]);
    const attente = async (cle: string) => (await etatValidations(org, CATEGORIES_VALIDATION.filter((c) => c.cle === cle))).at(0)!.enAttente;
    expect(await attente("ordres-mission-revision")).toBe(1);

    // La réviseuse change une date : montant recalculé, correction gardée dans l'historique.
    const { version } = await modifierOrdrePour(org, assistante, id, (await lire(id)).ordre.version, saisie({ missionnaires: [fiches.Agent], retour: "2027-01-12" }));
    await expect(agirSurOrdrePour(org, assistante, id, version - 1, "reviser")).rejects.toThrow(/changé entre-temps/);
    await agir(assistante, id, "reviser");
    expect(await attente("ordres-mission-validation")).toBe(1);
    await expect(agir(comptable, id, "regler", { caisseId: caisse })).rejects.toThrow(/pas ouverte/);
    // Le barème monte après la saisie : l'ordre garde le montant examiné.
    await modifierBaremePour(org, comptable.userId, bareme, { libelle: "Intérieur du pays", montantJournalier: 20_000 });
    await agir(pdg, id, "valider");
    expect(await titres(comptable)).toEqual([expect.stringMatching(/à mettre en paiement$/)]);
    expect(await titres(agent)).toEqual([expect.stringMatching(/validé$/)]);

    await expect(agir(comptable, id, "regler")).rejects.toThrow(/caisse/);
    expect((await lire(id)).ordre.statut).toBe("valide");
    expect(await db.select().from(attributionsPerdiem)).toEqual([]);
    await agir(comptable, id, "regler", { caisseId: caisse });
    const fini = await lire(id);
    expect(fini.etapes.map((e) => e.action)).toEqual(["soumettre", "corriger", "reviser", "valider", "regler"]);
    expect(fini.perdiems).toEqual([expect.objectContaining({ statut: "a_payer", montant: 30_000 })]);
    const [bon] = await db.select().from(bonsCaisse).where(eq(bonsCaisse.id, fini.bon!.id));
    expect(bon).toMatchObject({ statut: "approuve", montant: 45_000, nature: "mission", beneficiaireEmployeId: fiches.Agent, demandeParUserId: agent.userId, approuveParUserId: pdg.userId });
    await expect(agir(comptable, id, "regler", { caisseId: caisse })).rejects.toThrow(/pas ouverte/);
  });

  it("figure au planning une fois validé, sans doubler son perdiem", async () => {
    const lecteur = { userId: comptable.userId, droits: new Set<string>() };
    const periodes = await periodesDeduites(org, new Date("2027-01-10T00:00:00Z"), new Date("2027-01-15T00:00:00Z"), [agent.userId], lecteur, "Africa/Abidjan");
    expect(periodes.map((p) => [p.origine?.source, p.statut, p.lieu, p.fin.toISOString().slice(0, 10), p.origine?.lien])).toEqual([["ordre_mission", "en_mission", "Bouaké", "2027-01-13", null]]);
  });

  it("revient au département avec son motif, repart de zéro, ou s'annule", async () => {
    const id = await soumettre(saisie());
    // L'assistante part aussi : elle ne révise pas son propre déplacement.
    await expect(agir(assistante, id, "reviser")).rejects.toThrow(/pas ouverte/);
    await expect(agir(pdg, id, "renvoyer")).rejects.toThrow(/motif/);
    await agir(pdg, id, "renvoyer", { commentaire: "Préciser l'hôtel" });
    expect((await lire(id)).ordre).toMatchObject({ statut: "a_corriger", motif: "Préciser l'hôtel" });
    await expect(supprimerOrdrePour(org, agent, id, (await lire(id)).ordre.version)).rejects.toThrow(/jamais soumis/);
    await agir(agent, id, "soumettre");
    // La PDG valide sans attendre : elle a fait les deux regards.
    await agir(pdg, id, "valider");
    expect((await lire(id)).ordre).toMatchObject({ statut: "valide", motif: null, reviseParUserId: pdg.userId, valideParUserId: pdg.userId });
    const fiche = ficheOrdreMission(await titulairesVisas(org), await lire(id));
    expect(fiche).toMatchObject({ fermee: false, cases: [{ place: "missionnaire", nom: "Agent" }, { place: "assistant" }, { place: "pdg" }] });
    await agir(pdg, id, "annuler", { commentaire: "Mission reportée" });
    expect(await titres(assistante)).toContainEqual(expect.stringMatching(/annulé$/));
  });

  it("respecte le pouvoir de dépense de qui valide", async () => {
    const [m] = await db.select().from(memberships).where(eq(memberships.userId, pdg.userId));
    await db.insert(plafondsApprobation).values({ organizationId: org, roleId: m.roleId, montant: 50_000, modifieParUserId: pdg.userId });
    const id = await soumettre(saisie());
    await expect(agir(pdg, id, "valider")).rejects.toThrow(/pouvoir de dépense/);
    await db.delete(plafondsApprobation).where(eq(plafondsApprobation.organizationId, org));
    await agir(pdg, id, "valider");
  });

  it("la direction ouvre et ferme les départements", async () => {
    await expect(choisirDepartementsPour(org, assistante, [daf])).rejects.toThrow(/direction/);
    await choisirDepartementsPour(org, pdg, [daf]);
    await expect(creerOrdrePour(org, pdg, btp, saisie())).rejects.toThrow(/n'émet pas/);
    expect(await departementEmetteur(org, comptable.userId)).toMatchObject({ emetteur: true });
  });
});
