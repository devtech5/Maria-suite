import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, permissions, photosVisite, rapportsVisite, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { ficheRapportVisite } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { choixVisite, deposerPhotoVisitePour, enregistrerVisitePour, listerVisites, recevoirPiecePour, relireVisitePour, supprimerVisitePour, transmettreVisitePour, visiteDe } from "@/modules/projets/visites";
import { visiteVide, type ActeurVisite, type DonneesVisite } from "@/modules/projets/visites-regles";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

vi.mock("next/server", () => ({ after: (f: () => unknown) => f() }));

const depots = new Map<string, ArrayBuffer>();
vi.mock("@/lib/stockage", async (original) => ({
  ...(await original<typeof import("@/lib/stockage")>()),
  deposer: async ({ chemin, contenu }: { chemin: string; contenu: ArrayBuffer }) => (depots.set(chemin, contenu), { ok: true, chemin }),
  supprimer: async (chemin: string) => void depots.delete(chemin),
}));

const JOUR = "2027-01-12";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autreOrg: string;
let auteur: ActeurVisite;
let chef: ActeurVisite;
let direction: string;

async function membre(nom: string, droits: string[]): Promise<string> {
  const id = newId();
  const roleId = newId();
  await db.insert(users).values({ id, fullName: nom, email: `${id}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: nom });
  await db.insert(permissions).values(droits.map((key) => ({ key, moduleKey: "essai", label: key }))).onConflictDoNothing();
  await db.insert(rolePermissions).values(droits.map((permissionKey) => ({ roleId, permissionKey })));
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId: id, roleId, status: "actif" });
  return id;
}

const saisie = (v: Partial<DonneesVisite> = {}): DonneesVisite => ({
  ...visiteVide(JOUR),
  site: "Terrain de la Lagune",
  presents: [{ nom: "Moussa T.", fonction: "Technicien" }],
  constats: [{ id: newId(), corps: "", ouvrage: "", etat: null, note: "Terrain plat, clôturé sur deux côtés.", mesures: [] }],
  photos: [{ id: newId(), constatId: null, legende: "Vue d'ensemble" }],
  pieces: ["ACD ou titre foncier"],
  avis: "sous_reserve",
  conclusion: "Poursuivre après vérification du bornage.",
  ...v,
});

const titres = async (userId: string) => (await db.select({ t: notifications.titre }).from(notifications).where(eq(notifications.userId, userId))).map((n) => n.t);

/** Un rapport transmis, photo comprise. */
async function transmis(d = saisie()): Promise<{ id: string; numero: string }> {
  const id = newId();
  const r = await enregistrerVisitePour(org, auteur, id, d, null, JOUR);
  if (r.issue !== "enregistre") throw new Error("conflit");
  for (const p of r.manquantes) await deposerPhotoVisitePour(org, auteur, id, p, JPEG);
  return { id, ...(await transmettreVisitePour(org, auteur, id, JOUR)) };
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db));
  auteur = { userId: await membre("Technicien", ["projet.consulter"]), relecteur: false };
  chef = { userId: await membre("Responsable projets", ["projet.consulter", "projet.gerer"]), relecteur: true };
  direction = await membre("Direction", ["budgets.direction.valider"]);
}, 120_000);
afterAll(() => fermer());
beforeEach(() => depots.clear());

describe("saisie", () => {
  it("se rejoue sans doublon et signale un autre appareil", async () => {
    const id = newId();
    const d = saisie();
    const un = await enregistrerVisitePour(org, auteur, id, d, null, JOUR);
    expect(un).toMatchObject({ issue: "enregistre", manquantes: [d.photos[0].id] });
    if (un.issue !== "enregistre") return;
    // L'appareil n'a pas reçu la réponse et renvoie : conflit, rien n'est écrasé sans son accord.
    expect((await enregistrerVisitePour(org, auteur, id, { ...d, site: "Autre" }, null, JOUR)).issue).toBe("conflit");
    expect((await visiteDe(org, auteur, id))?.site).toBe("Terrain de la Lagune");
    expect(await enregistrerVisitePour(org, auteur, id, { ...d, site: "Autre" }, null, JOUR, { forcer: true })).toMatchObject({ issue: "enregistre", version: un.version + 1 });
    expect((await visiteDe(org, auteur, id))?.donnees).toEqual({ ...d, site: "Autre" });
  });

  it("un appareil n'est pas en conflit avec lui-même quand la réponse s'est perdue", async () => {
    const id = newId();
    const [mien, autre] = [newId(), newId()];
    await enregistrerVisitePour(org, auteur, id, saisie(), null, JOUR, { appareil: mien });
    expect(await enregistrerVisitePour(org, auteur, id, saisie(), null, JOUR, { appareil: mien })).toMatchObject({ issue: "enregistre", version: 2 });
    expect((await enregistrerVisitePour(org, auteur, id, saisie(), 1, JOUR, { appareil: autre })).issue).toBe("conflit");
    await enregistrerVisitePour(org, auteur, id, saisie(), 2, JOUR, { appareil: autre });
    expect((await enregistrerVisitePour(org, auteur, id, saisie(), 2, JOUR, { appareil: mien })).issue).toBe("conflit");
  });

  it("reste un brouillon privé, sans nom si l'auteur n'en a pas donné", async () => {
    const id = newId();
    await enregistrerVisitePour(org, auteur, id, saisie({ site: "" }), null, JOUR);
    expect((await visiteDe(org, auteur, id))?.donnees.site).toBe("");
    expect(await visiteDe(org, chef, id)).toBeNull();
    expect((await listerVisites(org, chef)).some((v) => v.id === id)).toBe(false);
    expect((await listerVisites(org, auteur)).some((v) => v.id === id)).toBe(true);
    await expect(enregistrerVisitePour(org, chef, id, saisie(), 1, JOUR, { forcer: true })).rejects.toThrow("autre personne");
    await expect(transmettreVisitePour(org, auteur, id, JOUR)).rejects.toThrow("Nommez le site");
    await expect(supprimerVisitePour(org, chef, id)).rejects.toThrow();
    await supprimerVisitePour(org, auteur, id);
    await expect(enregistrerVisitePour(org, auteur, id, saisie(), 1, JOUR, { forcer: true })).rejects.toThrow("n'existe plus");
  });

  it("ne traverse pas les entreprises", async () => {
    const id = newId();
    const d = saisie();
    await enregistrerVisitePour(org, auteur, id, d, null, JOUR);
    await expect(enregistrerVisitePour(autreOrg, auteur, id, d, 1, JOUR, { forcer: true })).rejects.toThrow("n'existe plus");
    expect(await visiteDe(autreOrg, auteur, id)).toBeNull();
    await expect(deposerPhotoVisitePour(autreOrg, auteur, id, d.photos[0].id, JPEG)).rejects.toThrow();
    await expect(enregistrerVisitePour(org, auteur, newId(), saisie({ projetId: newId() }), null, JOUR)).rejects.toThrow("projet choisi");
  });
});

describe("photos", () => {
  it("seules celles du rapport sont reçues, une fois, en JPEG", async () => {
    const id = newId();
    const d = saisie();
    const photo = d.photos[0].id;
    await enregistrerVisitePour(org, auteur, id, d, null, JOUR);
    await expect(transmettreVisitePour(org, auteur, id, JOUR)).rejects.toThrow("pas encore envoyée");
    await expect(deposerPhotoVisitePour(org, auteur, id, newId(), JPEG)).rejects.toThrow("pas dans le rapport");
    await expect(deposerPhotoVisitePour(org, auteur, id, photo, new Uint8Array([1, 2, 3, 4]))).rejects.toThrow("illisible");
    await expect(deposerPhotoVisitePour(org, chef, id, photo, JPEG)).rejects.toThrow();
    await deposerPhotoVisitePour(org, auteur, id, photo, JPEG);
    await deposerPhotoVisitePour(org, auteur, id, photo, JPEG);
    expect(depots.size).toBe(1);
    expect(await db.select().from(photosVisite).where(eq(photosVisite.rapportId, id))).toHaveLength(1);
  });
});

describe("circuit", () => {
  it("transmettre donne un numéro, une seule fois, et prévient le relecteur", async () => {
    const { id, numero } = await transmis();
    expect(numero).toMatch(/^RV-2027-\d{5}$/);
    expect(await transmettreVisitePour(org, auteur, id, JOUR)).toEqual({ numero });
    expect((await titres(chef.userId)).filter((t) => t.startsWith(numero))).toHaveLength(1);
    await expect(enregistrerVisitePour(org, auteur, id, saisie(), 2, JOUR, { forcer: true })).rejects.toThrow("transmis");
  });

  it("renvoyé, l'auteur corrige et le numéro reste", async () => {
    const d = saisie();
    const { id, numero } = await transmis(d);
    await expect(relireVisitePour(org, auteur, id, "valide", "")).rejects.toThrow("responsable de projets");
    await expect(relireVisitePour(org, chef, id, "a_corriger", " ")).rejects.toThrow("Dites ce qu'il faut corriger");
    await relireVisitePour(org, chef, id, "a_corriger", "Précisez le bornage.");
    expect(await titres(auteur.userId)).toContain(`${numero} · Rapport de visite à corriger`);
    const v = (await visiteDe(org, auteur, id))!;
    await enregistrerVisitePour(org, auteur, id, { ...d, conclusion: "Une borne manque à l'angle nord." }, v.version, JOUR);
    expect((await transmettreVisitePour(org, auteur, id, JOUR)).numero).toBe(numero);
    expect(await visiteDe(org, chef, id)).toMatchObject({ statut: "transmis", commentaire: null });
  });

  it("validé, il est figé, la direction est prévenue, les pièces se suivent encore", async () => {
    const d = saisie();
    const { id, numero } = await transmis(d);
    const avant = (await visiteDe(org, chef, id))!;
    // Le relecteur corrige pendant la relecture.
    await enregistrerVisitePour(org, chef, id, { ...d, lieu: "Bassam" }, avant.version, JOUR);
    await relireVisitePour(org, chef, id, "valide", "");
    await expect(relireVisitePour(org, chef, id, "a_corriger", "trop tard")).rejects.toThrow("n'attend pas");
    await expect(enregistrerVisitePour(org, chef, id, d, null, JOUR, { forcer: true })).rejects.toThrow();
    expect(await titres(direction)).toContain(`${numero} · Rapport de visite disponible`);

    const titulaires = await titulairesVisas(org);
    const signe = ficheRapportVisite(titulaires, (await visiteDe(org, chef, id))!);
    expect(signe).toMatchObject({ numero, fermee: false });
    expect(signe.cases[0].comptes).toEqual([auteur.userId]);

    expect((await listerVisites(org, chef)).find((v) => v.id === id)?.attendues).toEqual([{ nom: "ACD ou titre foncier", demandeeLe: JOUR, recueLe: null }]);
    await recevoirPiecePour(org, auteur, id, "ACD ou titre foncier", true, "2027-01-20");
    expect((await listerVisites(org, chef)).find((v) => v.id === id)?.attendues).toEqual([]);
    // Recevoir une pièce ne défait pas les signatures.
    expect(ficheRapportVisite(titulaires, (await visiteDe(org, chef, id))!).faits).toEqual(signe.faits);
    const [r] = await db.select().from(rapportsVisite).where(and(eq(rapportsVisite.id, id), eq(rapportsVisite.organizationId, org)));
    expect(r.pieces[0].recueLe).toBe("2027-01-20");
  });
});

it("l'écran de saisie propose projets, chantiers repérés et équipe", async () => {
  expect(Object.keys(await choixVisite(org))).toEqual(["projets", "reperes", "equipe"]);
});
