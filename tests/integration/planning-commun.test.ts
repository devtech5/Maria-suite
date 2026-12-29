import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { SaisieEvenement } from "@/modules/planning/agenda";
import type { ActeurDepartement } from "@/modules/planning/departement-regles";
import { evenementsAgenda, programmesAgenda } from "@/modules/planning/schema";
import { projets } from "@/modules/projets/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

vi.mock("server-only", () => ({}));

let db: typeof Db;
let fermer: () => Promise<void>;
let agenda: typeof import("@/modules/planning/agenda");
let dep: typeof import("@/modules/planning/departement");
let requetes: typeof import("@/modules/planning/requetes");
let org: string;
let autreOrg: string;
let pdg: string;
let assistante: string;
let awa: string;

const t = (iso: string) => new Date(`${iso}:00Z`);
const ABIDJAN = "Africa/Abidjan";
// Semaine du lundi 5 octobre 2026.
const DU = t("2026-10-05T00:00");
const AU = t("2026-10-12T00:00");
const MAINTENANT = t("2026-10-05T07:00");
const lecteur = (userId: string, ...droits: string[]) => ({ userId, droits: new Set(droits) });
const tenante = () => ({ userId: assistante, tient: true, gereEquipe: false });

async function compte(organizationId: string, nom: string, cle?: string): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId, key: cle ?? `r-${roleId}`, name: cle ? "PDG" : "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId, userId, roleId, status: "actif" });
  return userId;
}

const rdv = (r: Partial<SaisieEvenement> = {}): SaisieEvenement => ({
  titre: "Comité",
  genre: "reunion",
  mode: "sur_place",
  debut: t("2026-10-06T10:00"),
  fin: t("2026-10-06T11:00"),
  lieu: null,
  lien: null,
  participants: [],
  invites: null,
  projetId: null,
  note: null,
  confidentiel: false,
  urgent: false,
  decaler: false,
  ...r,
});
const lus = async () => new Map((await db.select().from(evenementsAgenda).where(eq(evenementsAgenda.organizationId, org))).map((e) => [e.titre, e]));

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  agenda = await import("@/modules/planning/agenda");
  dep = await import("@/modules/planning/departement");
  requetes = await import("@/modules/planning/requetes");
  ({ organizationId: org } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre entreprise"));
  pdg = await compte(org, "La Présidente", "poste-pdg");
  assistante = await compte(org, "Assistante");
  awa = await compte(org, "Awa");
});
afterAll(async () => fermer());

describe("agenda de la Présidente", () => {
  it("un rendez-vous s'inscrit au planning de la PDG et des conviés ; un second à la même heure est refusé", async () => {
    await agenda.enregistrerEvenementPour(org, tenante(), rdv({ participants: [awa] }), MAINTENANT);
    await expect(agenda.enregistrerEvenementPour(org, tenante(), rdv({ titre: "Banque" }), MAINTENANT)).rejects.toThrow();
    await expect(agenda.enregistrerEvenementPour(org, { ...tenante(), tient: false }, rdv(), MAINTENANT)).rejects.toThrow(/rôle/);
    const c = await requetes.planningSur(org, DU, AU, [pdg, awa, assistante], lecteur(assistante), ABIDJAN, MAINTENANT);
    expect(c.filter((x) => x.origine?.source === "agenda").map((x) => x.userId).sort()).toEqual([pdg, awa].sort());
  });

  it("un imprévu passe devant : le rendez-vous heurté est à replacer, puis se replace au premier créneau libre", async () => {
    await agenda.enregistrerEvenementPour(org, tenante(), rdv({ titre: "Ministère", urgent: true, debut: t("2026-10-06T09:30"), fin: t("2026-10-06T11:00") }), MAINTENANT);
    expect((await agenda.aReplacer(org)).map((e) => e.titre)).toEqual(["Comité"]);
    let e = await lus();
    expect(e.get("Ministère")).toMatchObject({ statut: "prevu", urgent: true });
    const c = await requetes.planningSur(org, DU, AU, [pdg, awa], lecteur(awa), ABIDJAN, MAINTENANT);
    expect(c.filter((x) => x.origine?.source === "agenda")).toMatchObject([{ userId: pdg, urgent: true, origine: { titre: "Ministère" } }]);

    const comite = e.get("Comité")!;
    await expect(agenda.replacerEvenementPour(org, tenante(), comite.id, comite.version + 1, MAINTENANT)).rejects.toThrow(/Rechargez/);
    const place = await agenda.replacerEvenementPour(org, tenante(), comite.id, comite.version, MAINTENANT);
    expect(place.debut).toEqual(t("2026-10-06T11:00"));
    e = await lus();
    expect(e.get("Comité")).toMatchObject({ statut: "prevu", debut: t("2026-10-06T11:00"), fin: t("2026-10-06T12:00") });
  });

  it("un imprévu peut décaler tout seul ce qu'il heurte", async () => {
    await agenda.enregistrerEvenementPour(org, tenante(), rdv({ titre: "Préfecture", urgent: true, decaler: true, debut: t("2026-10-06T11:00"), fin: t("2026-10-06T12:00") }), MAINTENANT);
    expect(await agenda.aReplacer(org)).toEqual([]);
    expect((await lus()).get("Comité")).toMatchObject({ statut: "prevu", debut: t("2026-10-06T12:00") });
  });

  it("un programme s'applique une fois, saute les places prises et ne se duplique pas", async () => {
    const ligne = (cle: string, jour: number, debutMinutes: number, titre: string) => ({ cle, jour, debutMinutes, finMinutes: debutMinutes + 60, titre, genre: "dossiers" as const, mode: "sur_place" as const, lieu: null, livrable: null });
    const id = await agenda.enregistrerProgrammePour(org, tenante(), { nom: "Ordinaire", portee: "direction", lignes: [ligne("a", 2, 570, "Heurté"), ligne("b", 3, 540, "Courrier")] });
    await agenda.appliquerProgrammePour(org, tenante(), id, "2026-10-05", 1, MAINTENANT);
    await agenda.appliquerProgrammePour(org, tenante(), id, "2026-10-05", 1, MAINTENANT);
    const e = await db.select().from(evenementsAgenda).where(eq(evenementsAgenda.programmeId, id));
    expect(e.map((x) => [x.titre, x.debut])).toEqual([["Courrier", t("2026-10-07T09:00")]]);
  });

  it("rien ne se lit d'une autre entreprise", async () => {
    expect(await agenda.evenementsEntre(autreOrg, DU, AU)).toEqual([]);
    expect(await agenda.programmesDe(autreOrg, "direction")).toEqual([]);
  });
});

describe("semaine type d'un collaborateur", () => {
  it("chacun suit la sienne ; attribuer celle d'un autre demande un droit ; une seule à la fois", async () => {
    const { MODELES_SEMAINE } = await import("@/modules/planning/modeles");
    const gestion = { userId: assistante, tient: false, gereEquipe: true };
    const [un, deux] = [await agenda.enregistrerProgrammePour(org, gestion, { nom: "Commercial BTP", portee: "equipe", lignes: MODELES_SEMAINE[2].lignes }), await agenda.enregistrerProgrammePour(org, gestion, { nom: "Assistante", portee: "equipe", lignes: MODELES_SEMAINE[0].lignes })];
    const simple = { userId: awa, tient: false, gereEquipe: false };
    await expect(agenda.enregistrerProgrammePour(org, simple, { nom: "Mienne", portee: "equipe", lignes: MODELES_SEMAINE[0].lignes })).rejects.toThrow();
    await expect(agenda.attribuerSemaineTypePour(org, simple, { userId: assistante, programmeId: un, debut: "2026-10-05", fin: null })).rejects.toThrow();
    await agenda.attribuerSemaineTypePour(org, simple, { userId: awa, programmeId: un, debut: "2026-10-05", fin: null });
    await agenda.attribuerSemaineTypePour(org, gestion, { userId: awa, programmeId: deux, debut: "2026-10-08", fin: null });
    const suivies = (await agenda.semainesTypesSuivies(org, "2026-10-05")).filter((s) => s.userId === awa);
    expect(suivies.map((s) => [s.programme, s.debut, s.fin])).toEqual([["Commercial BTP", "2026-10-05", "2026-10-07"], ["Assistante", "2026-10-08", null]]);
    const c = (await requetes.planningSur(org, DU, AU, [awa], lecteur(pdg), ABIDJAN, MAINTENANT)).filter((x) => x.origine?.source === "semaine");
    expect(c.filter((x) => x.debut >= t("2026-10-08T00:00")).every((x) => x.habituel)).toBe(true);
    await expect(agenda.supprimerProgrammePour(org, gestion, deux)).rejects.toThrow();
  });
});

describe("planning de département", () => {
  let btp: string;
  let villa: string;
  let etude: string;
  const chef = (r: Partial<ActeurDepartement> = {}): ActeurDepartement => ({ userId: awa, estProprietaire: false, serviceId: btp, valide: false, ...r });
  const direction = (): ActeurDepartement => ({ userId: pdg, estProprietaire: false, serviceId: null, valide: true });

  beforeAll(async () => {
    [btp, villa, etude] = [newId(), newId(), newId()];
    await db.insert(services).values({ id: btp, organizationId: org, code: "essai_btp", libelle: "BTP d'essai" });
    await db.insert(projets).values([
      { id: villa, organizationId: org, code: "P-1", nom: "Villa", statut: "en_cours" },
      { id: etude, organizationId: org, code: "P-2", nom: "Étude", statut: "preparation" },
    ]);
  });

  it("sur un projet lancé seulement ; validé, il s'inscrit au planning commun ; renvoyé, il en sort", async () => {
    const cadre = { serviceId: btp, titre: "Coulage", debut: "2026-10-05", fin: "2026-10-09" };
    await expect(dep.creerPlanningPour(org, chef(), { ...cadre, projetIds: [etude] })).rejects.toThrow();
    await expect(dep.creerPlanningPour(org, chef({ serviceId: null }), { ...cadre, projetIds: [villa] })).rejects.toThrow(/département/);
    const id = await dep.creerPlanningPour(org, chef(), { ...cadre, projetIds: [villa] });
    await expect(dep.agirSurPlanningPour(org, chef(), id, 1, "proposer", null)).rejects.toThrow(/activité/);
    const v = await dep.enregistrerPlanningPour(org, chef(), id, 1, { ...cadre, projetIds: [villa], lignes: [{ jour: "2026-10-09", debut: "08:00", fin: "12:00", projetId: villa, activite: "Coulage dalle", userId: awa, lieu: "Cocody", surTerrain: true }] });
    await dep.agirSurPlanningPour(org, chef(), id, v, "proposer", null);
    const lignes = async () => (await requetes.planningSur(org, DU, AU, [awa], lecteur(assistante), ABIDJAN, MAINTENANT)).filter((x) => x.origine?.source === "departement");
    expect(await lignes()).toEqual([]);
    await expect(dep.agirSurPlanningPour(org, chef(), id, v + 1, "valider", null)).rejects.toThrow();
    await dep.agirSurPlanningPour(org, direction(), id, v + 1, "valider", null);
    expect(await lignes()).toMatchObject([{ statut: "sur_terrain", lieu: "Cocody", origine: { reference: "PLD-2026-00001", titre: "Coulage dalle, Villa" } }]);
    await dep.agirSurPlanningPour(org, direction(), id, v + 2, "renvoyer", "Décaler d'un jour");
    expect(await lignes()).toEqual([]);
    expect(await dep.planningPour(autreOrg, direction(), id)).toBeNull();
  });
});

it("les programmes portent une portée connue", async () => {
  expect([...new Set((await db.select({ p: programmesAgenda.portee }).from(programmesAgenda)).map((x) => x.p))].sort()).toEqual(["direction", "equipe"]);
});
