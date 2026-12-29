import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { departementsDuCompte } from "@/modules/besoins/requetes";
import {
  accuserPour,
  consignerEnvoi,
  courriersRecus,
  ficheDe,
  imputerPour,
  mesCourriers,
  modifierPour,
  nombreARecevoir,
  relancerCourriersPour,
  reorienterPour,
  reprendrePour,
  retirerPour,
  tousLesCourriers,
  traiterPour,
  voitFiche,
} from "@/modules/courriers/donnees";
import type { ActeurCourrier } from "@/modules/courriers/regles";
import { imputationsCourrier } from "@/modules/courriers/schema";
import { brouillonCourrier, creerCourrierDans, type OrigineCourrier, type SaisieCourrier } from "@/modules/documents/courriers";
import { fichesEnAttente } from "@/modules/documents/visas/attente";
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
const acteur = async (userId: string, x: Partial<ActeurCourrier> = {}): Promise<ActeurCourrier> => ({ userId, estProprietaire: false, gerer: false, consulter: false, imputer: false, serviceIds: (await departementsDuCompte(org, userId)).map((d) => d.id), ...x });
const cloche = async (userId: string) => (await db.select({ t: notifications.titre }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.categorie, "courrier"))).orderBy(desc(notifications.createdAt))).map((n) => n.t);
const ecrire = async (x: Partial<SaisieCourrier> = {}, userId = u.auteur, origine?: OrigineCourrier) => (await db.transaction((tx) => creerCourrierDans(tx, org, { ...saisie, ...x }, userId, origine))).id;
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
    await modifierPour(org, auteur, id, { ...saisie, objet: "Corrigé" });
    await imputerPour(org, auteur, id, { ...imputation, serviceIds: [dep.LOG] });
  });

  it("un envoi réussi fige le courrier, un échec non", async () => {
    const auteur = await acteur(u.auteur);
    const id = await ecrire();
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
