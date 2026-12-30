import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, permissions, rolePermissions, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { departementsDuCompte } from "@/modules/besoins/requetes";
import {
  accuserPour,
  consignerEnvoi,
  courriersAExaminer,
  courriersRecus,
  examinerPour,
  ficheDe,
  imputerPour,
  mesCourriers,
  modifierPour,
  nombreAExaminer,
  nombreARecevoir,
  relancerCourriersPour,
  reorienterPour,
  reprendreCourrierPour,
  reprendrePour,
  retirerPour,
  soumettrePour,
  tousLesCourriers,
  traiterPour,
  voitFiche,
} from "@/modules/courriers/donnees";
import type { ActeurCourrier } from "@/modules/courriers/regles";
import { imputationsCourrier } from "@/modules/courriers/schema";
import { brouillonCourrier, creerCourrierDans, type OrigineCourrier, type SaisieCourrier } from "@/modules/documents/courriers";
import { fichesEnAttente } from "@/modules/documents/visas/attente";
import { courriers } from "@/modules/documents/schema";
import { creerSalariePour } from "@/modules/personnes/creation";
import { employees } from "@/modules/personnes/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
const u: Record<"auteur" | "comptable" | "collegue" | "logisticien" | "gerante", string> = { auteur: "", comptable: "", collegue: "", logisticien: "", gerante: "" };
const dep: Record<string, string> = {};

const saisie: SaisieCourrier = { lieu: "Abidjan", dateCourrier: "2026-12-29", destinataire: null, objet: "Remboursement", corps: "Merci de rembourser.", signataire: "Auteur", fonction: null };
const imputation = { destinataireUserId: null, instructions: "Pour suite", delaiReponse: "", priorite: "normale" };

async function compte(nom: string, service: string | null, cleRole = "secretaire"): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  let [role] = await db.select().from(roles).where(and(eq(roles.organizationId, org), eq(roles.key, cleRole)));
  if (!role) [role] = await db.insert(roles).values({ id: newId(), organizationId: org, key: cleRole, name: cleRole, isSystem: true }).returning();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId: role.id, status: "actif" });
  if (service) {
    const { id } = await creerSalariePour(org, { nom, poste: "Agent", debut: "2026-01-05", salaireBase: 200_000, service }, userId);
    await db.update(employees).set({ userId }).where(eq(employees.id, id));
  }
  return userId;
}
const acteur = async (userId: string, x: Partial<ActeurCourrier> = {}): Promise<ActeurCourrier> => ({ userId, estProprietaire: false, gerer: false, consulter: false, imputer: false, verifier: false, valider: false, estPdg: false, serviceIds: (await departementsDuCompte(org, userId)).map((d) => d.id), ...x });
const cloche = async (userId: string) => (await db.select({ t: notifications.titre }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.categorie, "courrier"))).orderBy(desc(notifications.createdAt))).map((n) => n.t);
const brouillon = async (x: Partial<SaisieCourrier> = {}, userId = u.auteur, origine?: OrigineCourrier) => (await db.transaction((tx) => creerCourrierDans(tx, org, { ...saisie, ...x }, userId, origine))).id;
/** Un courrier déjà validé : ces essais portent sur ce qui vient après l'examen. */
const ecrire = async (...x: Parameters<typeof brouillon>) => {
  const id = await brouillon(...x);
  await db.update(courriers).set({ statut: "valide" }).where(eq(courriers.id, id));
  return id;
};
const ligne = async (id: string, serviceId: string) => (await ficheDe(org, id))!.imputations.find((i) => i.serviceId === serviceId)!;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  for (const [code, libelle] of [["CPT", "Comptabilité générale"], ["LOG", "Parc et logistique"], ["VID", "Archives anciennes"], ["BET", "Bureau d'études"]]) {
    const [s] = await db.insert(services).values({ id: newId(), organizationId: org, code, libelle }).returning();
    dep[code] = s.id;
  }
  u.auteur = await compte("Auteur Test", "Bureau d'études");
  u.comptable = await compte("Comptable Test", "Comptabilité générale");
  u.collegue = await compte("Collègue Test", "Comptabilité générale");
  u.logisticien = await compte("Logisticien Test", "Parc et logistique");
  u.gerante = await compte("Gérante Test", null, "gerant");
});
afterAll(async () => fermer());

describe("courriers imputés, sur une vraie base", () => {
  it("un courrier, deux départements : chacun accuse réception et répond de son côté", async () => {
    const id = await ecrire();
    const auteur = await acteur(u.auteur);
    const comptable = await acteur(u.comptable);
    expect(await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT, dep.LOG] })).toEqual(["Comptabilité générale", "Parc et logistique"]);
    expect((await cloche(u.comptable))[0]).toContain("Comptabilité générale");
    expect(await cloche(u.auteur)).toEqual([]);
    expect(await nombreARecevoir(org, comptable)).toBe(1);
    expect((await courriersRecus(org, comptable))[0].imputations).toHaveLength(1);

    // Deux départements, pas trois fois le même.
    await expect(imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT] })).rejects.toThrow(/déjà imputé/);
    // Transmis : il ne bouge plus.
    await expect(modifierPour(org, auteur, id, saisie)).rejects.toThrow(/déjà transmis/);
    await expect(retirerPour(org, auteur, id)).rejects.toThrow(/déjà transmis/);

    const i = await ligne(id, dep.CPT);
    await expect(accuserPour(org, await acteur(u.logisticien), i.id)).rejects.toThrow(/autre département/);
    await expect(accuserPour(org, auteur, i.id)).rejects.toThrow(/autre département/);
    await accuserPour(org, comptable, i.id);
    await expect(reprendrePour(org, auteur, i.id)).rejects.toThrow(/déjà reçu/);
    await traiterPour(org, comptable, i.id, { reponse: "Remboursé ce jour." });
    await expect(traiterPour(org, await acteur(u.collegue), i.id, { reponse: "Encore." })).rejects.toThrow();
    expect(await ligne(id, dep.CPT)).toMatchObject({ statut: "traite", reponse: "Remboursé ce jour.", traitePar: "Comptable Test" });
    expect((await ligne(id, dep.LOG)).statut).toBe("impute");
    expect((await cloche(u.auteur))[0]).toContain("réponse de Comptabilité générale");
    expect((await mesCourriers(org, u.auteur, "rembours")).map((c) => c.id)).toContain(id);
    expect(await mesCourriers(org, u.auteur, "100%")).toEqual([]);
  });

  it("deux réponses en même temps : une seule passe", async () => {
    const id = await ecrire();
    await imputerPour(org, await acteur(u.auteur), id, { ...imputation, serviceIds: [dep.CPT] });
    const i = await ligne(id, dep.CPT);
    const [a, b] = [await acteur(u.comptable), await acteur(u.collegue)];
    const r = await Promise.allSettled([traiterPour(org, a, i.id, { reponse: "Un." }), traiterPour(org, b, i.id, { reponse: "Deux." })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("répondre par courrier remet la lettre à l'expéditeur, qui ne la voyait pas avant", async () => {
    const id = await ecrire({ confidentiel: true });
    await imputerPour(org, await acteur(u.auteur), id, { ...imputation, serviceIds: [dep.CPT], destinataireUserId: u.comptable });
    const comptable = await acteur(u.comptable);
    const auteur = await acteur(u.auteur);
    const reponse = await ecrire({ objet: "Réponse", confidentiel: true }, u.comptable, { enReponseA: id });
    expect(voitFiche(auteur, (await ficheDe(org, reponse))!)).toBe(false);
    const i = await ligne(id, dep.CPT);
    // Une lettre sans rapport ne clôt rien.
    await expect(traiterPour(org, comptable, i.id, { reponse: "", reponseCourrierId: await ecrire({}, u.comptable) })).rejects.toThrow(/pas votre réponse/);
    await traiterPour(org, comptable, i.id, { reponse: "", reponseCourrierId: reponse });
    const remise = (await ficheDe(org, reponse))!;
    expect(voitFiche(auteur, remise)).toBe(true);
    expect(voitFiche(await acteur(u.collegue), remise)).toBe(false);
    await expect(modifierPour(org, comptable, reponse, saisie)).rejects.toThrow(/déjà transmis/);
  });

  it("un confidentiel nominatif reste invisible au reste du département et à qui voit tout", async () => {
    const id = await ecrire({ confidentiel: true });
    await imputerPour(org, await acteur(u.auteur), id, { ...imputation, serviceIds: [dep.CPT], destinataireUserId: u.comptable });
    const f = (await ficheDe(org, id))!;
    expect(voitFiche(await acteur(u.comptable), f)).toBe(true);
    const collegue = await acteur(u.collegue);
    expect(voitFiche(collegue, f)).toBe(false);
    expect((await courriersRecus(org, collegue)).map((c) => c.id)).not.toContain(id);
    const gerante = await acteur(u.gerante, { gerer: true, consulter: true, imputer: true });
    expect((await tousLesCourriers(org, gerante)).map((c) => c.id)).not.toContain(id);
  });

  it("département sans compte : la direction reçoit, sauf confidentiel", async () => {
    const auteur = await acteur(u.auteur);
    const id = await ecrire();
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.VID] });
    expect((await cloche(u.gerante))[0]).toContain("Archives anciennes");
    await accuserPour(org, await acteur(u.gerante, { imputer: true }), (await ligne(id, dep.VID)).id);
    await expect(imputerPour(org, auteur, await ecrire({ confidentiel: true }), { ...imputation, serviceIds: [dep.VID] })).rejects.toThrow(/lu par personne/);
    await expect(imputerPour(org, auteur, await ecrire(), { ...imputation, serviceIds: [dep.LOG], destinataireUserId: u.comptable })).rejects.toThrow(/pas de ce département/);
    await expect(imputerPour(org, await acteur(u.logisticien), id, { ...imputation, serviceIds: [dep.LOG] })).rejects.toThrow(/ne pouvez pas/);
  });

  it("se réoriente vers le bon département, et se reprend tant que personne ne l'a reçu", async () => {
    const auteur = await acteur(u.auteur);
    const id = await ecrire();
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT] });
    const comptable = await acteur(u.comptable);
    const i = await ligne(id, dep.CPT);
    await accuserPour(org, comptable, i.id);
    expect(await reorienterPour(org, comptable, i.id, dep.LOG)).toBe("Parc et logistique");
    expect(await ligne(id, dep.LOG)).toMatchObject({ statut: "impute", recuLe: null });
    expect((await courriersRecus(org, comptable)).map((c) => c.id)).not.toContain(id);
    await reprendrePour(org, auteur, i.id);
    // Reprise, l'imputation libère le courrier : il se corrige et se réimpute au même département.
    await reprendreCourrierPour(org, auteur, id);
    await modifierPour(org, auteur, id, { ...saisie, objet: "Corrigé" });
    await expect(imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.LOG] })).rejects.toThrow(/pas encore validé/);
    await db.update(courriers).set({ statut: "valide" }).where(eq(courriers.id, id));
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.LOG] });
  });

  it("un envoi réussi fige le courrier, un échec non", async () => {
    const auteur = await acteur(u.auteur);
    const id = await brouillon();
    await consignerEnvoi(org, u.auteur, id, { canal: "email", destinataire: "a@exemple.test", statut: "echec", raison: "Panne" });
    await modifierPour(org, auteur, id, saisie);
    await consignerEnvoi(org, u.auteur, id, { canal: "email", destinataire: "a@exemple.test", statut: "envoye", raison: null });
    await expect(modifierPour(org, auteur, id, saisie)).rejects.toThrow(/déjà transmis/);
  });

  it("relance les retards une fois par jour", async () => {
    const id = await ecrire();
    await imputerPour(org, await acteur(u.auteur), id, { ...imputation, serviceIds: [dep.LOG] });
    await db.update(imputationsCourrier).set({ delaiReponse: "2026-01-02" }).where(eq(imputationsCourrier.courrierId, id));
    expect(await relancerCourriersPour(org)).toBe(1);
    expect(await relancerCourriersPour(org)).toBe(0);
    expect((await cloche(u.logisticien))[0]).toContain("sans réponse");
  });

  it("propose à chacun sa propre signature, pas celle du dernier rédacteur", async () => {
    await ecrire({ signataire: "Directrice", fonction: "Directrice générale" });
    expect(await brouillonCourrier(org, u.logisticien)).toMatchObject({ signataire: "Logisticien Test", fonction: "Agent" });
    expect(await brouillonCourrier(org, u.auteur)).toMatchObject({ signataire: "Directrice", fonction: "Directrice générale" });
  });

  it("réclame la signature au signataire quand il n'est pas l'auteur", async () => {
    const pourAutrui = await ecrire({ signataire: "Comptable Test" });
    const soi = await ecrire({ signataire: "Auteur Test" });
    const cles = (await fichesEnAttente(org)).filter((f) => f.fiche.type === "courrier").map((f) => f.fiche.cle);
    expect(cles).toContain(pourAutrui);
    expect(cles).not.toContain(soi);
  });
});

describe("examen avant impression et envoi, sur une vraie base", () => {
  let assistante: ActeurCourrier;
  let pdg: ActeurCourrier;
  let auteur: ActeurCourrier;
  const version = async (id: string) => (await ficheDe(org, id))!.courrier.version;

  beforeAll(async () => {
    const [idA, idP] = [await compte("Assistante Test", null, "poste-assistant"), await compte("Dirigeante Test", null, "poste-pdg")];
    await db.insert(permissions).values(["verifier", "valider"].map((g) => ({ key: `courrier.${g}`, moduleKey: "courrier", label: g, description: g }))).onConflictDoNothing();
    const accorder = async (cle: string, droit: string) => {
      const [r] = await db.update(roles).set({ isSystem: false }).where(and(eq(roles.organizationId, org), eq(roles.key, cle))).returning();
      await db.insert(rolePermissions).values({ roleId: r.id, permissionKey: droit });
    };
    await accorder("poste-assistant", "courrier.verifier");
    await accorder("poste-pdg", "courrier.valider");
    assistante = await acteur(idA, { verifier: true });
    pdg = await acteur(idP, { valider: true, estPdg: true });
    auteur = await acteur(u.auteur);
  });

  it("l'assistante, puis la PDG, puis l'auteur : chacun est prévenu à son tour", async () => {
    const id = await brouillon({ objet: "Offre de service" });
    expect(await soumettrePour(org, auteur, id)).toBe("a_verifier");
    expect((await cloche(assistante.userId))[0]).toContain("à vérifier");
    expect(await cloche(pdg.userId)).toEqual([]);
    expect(await nombreAExaminer(org, assistante)).toBe(1);
    expect(await nombreAExaminer(org, pdg)).toBe(0);
    await expect(soumettrePour(org, auteur, id)).rejects.toThrow(/déjà soumis/);
    await expect(modifierPour(org, auteur, id, saisie)).rejects.toThrow(/en cours d'examen/);
    await expect(examinerPour(org, auteur, id, { geste: "verifier", version: await version(id) })).rejects.toThrow();

    await examinerPour(org, assistante, id, { geste: "verifier", version: await version(id) });
    expect((await cloche(pdg.userId))[0]).toContain("à valider");
    await expect(examinerPour(org, assistante, id, { geste: "valider", version: await version(id) })).rejects.toThrow();
    await expect(imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT] })).rejects.toThrow(/pas encore validé/);

    await examinerPour(org, pdg, id, { geste: "valider", version: await version(id) });
    expect((await cloche(auteur.userId))[0]).toContain("validé");
    const f = (await ficheDe(org, id))!;
    expect(f.courrier).toMatchObject({ statut: "valide", verifieParUserId: assistante.userId, valideParUserId: pdg.userId });
    expect(f.etapes.map((e) => e.action)).toEqual(["soumettre", "verifier", "valider"]);
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT] });
    await expect(reprendreCourrierPour(org, auteur, id)).rejects.toThrow(/déjà transmis/);
  });

  it("renvoyé avec un motif, corrigé, il repart au début ; on ne décide que de ce qu'on a lu", async () => {
    const id = await brouillon({ confidentiel: true });
    await soumettrePour(org, auteur, id);
    expect(voitFiche(assistante, (await ficheDe(org, id))!)).toBe(true);
    const lue = await version(id);
    await examinerPour(org, assistante, id, { geste: "verifier", version: lue });
    await expect(examinerPour(org, pdg, id, { geste: "renvoyer", version: await version(id), motif: " " })).rejects.toThrow(/ce qu'il faut corriger/);
    await expect(examinerPour(org, pdg, id, { geste: "valider", version: lue })).rejects.toThrow(/vient de changer/);
    await examinerPour(org, pdg, id, { geste: "renvoyer", version: await version(id), motif: "Le montant est faux." });
    expect((await ficheDe(org, id))!.courrier).toMatchObject({ statut: "brouillon", motifRenvoi: "Le montant est faux.", verifieLe: null });
    expect((await mesCourriers(org, u.auteur)).find((c) => c.id === id)?.aCorriger).toBe(true);
    await modifierPour(org, auteur, id, { ...saisie, confidentiel: true });
    expect(await soumettrePour(org, auteur, id)).toBe("a_verifier");
    // Une coquille corrigée par l'assistante laisse sa trace.
    await modifierPour(org, assistante, id, { ...saisie, confidentiel: true, objet: "Coquille ôtée" });
    expect((await ficheDe(org, id))!.etapes.at(-1)).toMatchObject({ action: "corriger", par: "Assistante Test" });
    expect((await courriersAExaminer(org, assistante)).aVerifier.map((c) => c.id)).toContain(id);
  });

  it("la lettre de l'assistante va droit à la PDG ; celle de la PDG n'attend personne ; l'importé se distribue", async () => {
    expect(await soumettrePour(org, assistante, await brouillon({}, assistante.userId))).toBe("a_valider");
    const sien = await brouillon({}, pdg.userId);
    expect(await soumettrePour(org, pdg, sien)).toBe("valide");
    expect((await ficheDe(org, sien))!.courrier.valideParUserId).toBe(pdg.userId);
    const recu = await brouillon({}, u.auteur, { original: { chemin: "x/y.pdf", nom: "y.pdf", type: "application/pdf" } });
    await imputerPour(org, auteur, recu, { ...imputation, serviceIds: [dep.CPT] });
  });

  it("une réponse par courrier se remet une fois validée", async () => {
    const id = await ecrire();
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.CPT] });
    const reponse = await brouillon({}, u.comptable, { enReponseA: id });
    const i = await ligne(id, dep.CPT);
    await expect(traiterPour(org, await acteur(u.comptable), i.id, { reponse: "", reponseCourrierId: reponse })).rejects.toThrow(/pas encore validé/);
  });
});
