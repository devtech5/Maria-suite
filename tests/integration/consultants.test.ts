import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, users } from "@/db/schema";
import { appliquerGestePour } from "@/lib/fiches/geste";
import { newId } from "@/lib/ids";
import {
  ajouterRecommandationPour,
  avancerMissionPour,
  cabinetPour,
  cabinetsDe,
  creerCabinetPour,
  creerMissionPour,
  fournisseursLibres,
  modifierCabinetPour,
  noterRencontrePour,
  rappelerConsultantsPour,
  recommandationsDe,
  repondreRecommandationPour,
  urlPiecePour,
  type NouveauCabinet,
} from "@/modules/consultants/requetes";
import { piecesConsultants } from "@/modules/consultants/schema";
import { creerTiersPour } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autreOrg: string;
let gerant: string;
let technicien: string;
let comptable: string;

async function compte(nom: string, cleRole: string): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  let [role] = await db.select().from(roles).where(and(eq(roles.organizationId, org), eq(roles.key, cleRole)));
  if (!role) [role] = await db.insert(roles).values({ id: newId(), organizationId: org, key: cleRole, name: cleRole, isSystem: true }).returning();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId: role.id, status: "actif" });
  return userId;
}

const saisie = (plus: Partial<NouveauCabinet> = {}): NouveauCabinet => ({
  tiersId: null, nom: "Cabinet Exemple", telephone: null, email: null, ville: null, contactNom: "Awa Exemple", contactFonction: "Expert-comptable",
  domaine: "comptabilite", objet: null, suiviParUserId: null, contratReference: null, contratDebut: "2026-01-01", contratFin: "2027-01-10", honoraires: 250_000, periodicite: "mois", notes: null, ...plus,
});
const tout = () => ({ userId: gerant, consulter: true, gerer: true });
const lecture = () => ({ userId: comptable, consulter: true, gerer: false });
const confie = () => ({ userId: technicien, consulter: false, gerer: false });
const cloche = async (u: string) => (await db.select({ t: notifications.titre }).from(notifications).where(and(eq(notifications.userId, u), eq(notifications.categorie, "consultant")))).map((n) => n.t);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre entreprise"));
  gerant = await compte("Gérante", "gerant");
  comptable = await compte("Lectrice", "secretaire");
  technicien = await compte("Technicien", "collaborateur");
});
afterAll(async () => fermer());

describe("cabinets consultants sur une vraie base", () => {
  it("reprend un fournisseur connu une seule fois, et cache les honoraires à qui ne gère pas", async () => {
    const { id: tiersId } = await creerTiersPour(org, { nom: "Cabinet déjà fournisseur", estClient: false, estFournisseur: true });
    const id = await creerCabinetPour(org, gerant, saisie({ tiersId, nom: null }));
    await expect(creerCabinetPour(org, gerant, saisie({ tiersId, nom: null }))).rejects.toThrow(/déjà inscrit/);
    expect(await fournisseursLibres(org)).toEqual([]);
    expect((await cabinetPour(org, tout(), id))?.cabinet).toMatchObject({ nom: "Cabinet déjà fournisseur", honoraires: 250_000 });
    expect((await cabinetPour(org, tout(), id))?.contacts).toMatchObject([{ nom: "Awa Exemple", principal: true }]);
    expect((await cabinetPour(org, lecture(), id))?.cabinet).toMatchObject({ honoraires: null, periodicite: null });
    expect(await cabinetPour(org, confie(), id)).toBeNull();
    expect(await cabinetPour(autreOrg, tout(), id)).toBeNull();
    // Supprimé avant tout suivi, il se réinscrit.
    expect((await appliquerGestePour(org, gerant, "cabinet_consultant", id, "supprimer")).ok).toBe(true);
    await expect(creerCabinetPour(org, gerant, saisie({ tiersId, nom: null }))).resolves.toBeTruthy();
  });

  it("numérote les missions, exige un motif d'annulation et ne les range pas chez un autre cabinet", async () => {
    const [a, b] = [await creerCabinetPour(org, gerant, saisie({ nom: "Cabinet A" })), await creerCabinetPour(org, gerant, saisie({ nom: "Cabinet B", domaine: "qhse" }))];
    expect(await creerMissionPour(org, gerant, a, { objet: "États financiers", description: null, debut: null, echeance: null })).toMatch(/^MC-\d{4}-00001$/);
    const m = (await cabinetPour(org, tout(), a))!.missions[0];
    await expect(noterRencontrePour(org, gerant, b, { genre: "visite", jour: "2026-12-01", missionId: m.id, participants: null, compteRendu: null })).rejects.toThrow(/Mission introuvable/);
    await expect(avancerMissionPour(org, gerant, m.id, "annulee", null)).rejects.toThrow(/pourquoi/);
    await avancerMissionPour(org, gerant, m.id, "terminee", null);
    await expect(avancerMissionPour(org, gerant, m.id, "en_cours", null)).rejects.toThrow(/déjà « terminée »/);
    expect((await appliquerGestePour(org, gerant, "cabinet_consultant", a, "supprimer")).ok).toBe(false);
  });

  it("confie une recommandation : le responsable ne voit que les siennes et la déclare appliquée", async () => {
    const id = await creerCabinetPour(org, gerant, saisie({ nom: "Cabinet QHSE", domaine: "qhse", suiviParUserId: gerant }));
    const s = { priorite: "haute" as const, echeance: "2027-02-01", missionId: null };
    await ajouterRecommandationPour(org, gerant, id, { ...s, texte: "Afficher le plan d'évacuation", responsableUserId: technicien });
    await ajouterRecommandationPour(org, gerant, id, { ...s, texte: "Former deux secouristes", responsableUserId: null });
    expect(await cloche(technicien)).toEqual([expect.stringMatching(/Cabinet QHSE : une recommandation à appliquer avant le 01\/02\/2027/)]);
    const siennes = await recommandationsDe(org, confie());
    expect(siennes.map((r) => r.texte)).toEqual(["Afficher le plan d'évacuation"]);
    const autre = (await recommandationsDe(org, tout(), id)).find((r) => !r.responsableUserId)!;
    await expect(repondreRecommandationPour(org, confie(), autre.id, "faite", null)).rejects.toThrow(/introuvable/);
    await expect(repondreRecommandationPour(org, confie(), siennes[0].id, "ecartee", "Trop cher")).rejects.toThrow(/quelqu'un d'autre/);
    await repondreRecommandationPour(org, confie(), siennes[0].id, "faite", "Affiché à chaque étage");
    expect((await recommandationsDe(org, confie()))[0]).toMatchObject({ statut: "faite", reponse: "Affiché à chaque étage" });
    expect(await cloche(gerant)).toContainEqual(expect.stringMatching(/recommandation est appliquée/));
  });

  it("réserve le contrat déposé à qui gère les cabinets", async () => {
    const id = await creerCabinetPour(org, gerant, saisie({ nom: "Cabinet juridique", domaine: "juridique" }));
    const piece = (genre: "contrat" | "rapport") => ({ id: newId(), organizationId: org, cabinetId: id, genre, nom: genre, recueLe: "2026-12-01", chemin: `${org}/${genre}.pdf`, nomFichier: `${genre}.pdf`, typeMime: "application/pdf", tailleOctets: 10 });
    const contrat = piece("contrat");
    await db.insert(piecesConsultants).values([contrat, piece("rapport")]);
    expect((await cabinetPour(org, tout(), id))!.pieces).toHaveLength(2);
    expect((await cabinetPour(org, lecture(), id))!.pieces.map((p) => p.genre)).toEqual(["rapport"]);
    expect(await urlPiecePour(org, lecture(), contrat.id)).toBeNull();
  });

  it("rappelle une fois, et de nouveau quand le contrat est prolongé", async () => {
    // Les contrats des essais précédents finissent aussi le 10/01/2027.
    const id = await creerCabinetPour(org, gerant, saisie({ nom: "Cabinet à renouveler" }));
    const pour = async () => (await cloche(gerant)).filter((t) => t.includes("Cabinet à renouveler"));
    await rappelerConsultantsPour(org, "2026-12-01");
    expect(await pour()).toHaveLength(0);
    await rappelerConsultantsPour(org, "2026-12-30");
    expect(await rappelerConsultantsPour(org, "2026-12-30")).toBe(0);
    expect(await pour()).toEqual(["Contrat de Cabinet à renouveler : fin le 10/01/2027"]);
    const c = (await cabinetsDe(org, tout())).find((x) => x.id === id)!;
    const { domaine, objet, suiviParUserId, contratReference, contratDebut, honoraires, periodicite, notes } = c;
    await modifierCabinetPour(org, gerant, id, { domaine, objet, suiviParUserId, contratReference, contratDebut, contratFin: "2028-01-10", honoraires, periodicite, notes }, true);
    expect(await rappelerConsultantsPour(org, "2027-06-01")).toBe(1); // la recommandation sans responsable, en retard
    await rappelerConsultantsPour(org, "2027-12-20");
    expect(await pour()).toHaveLength(2);
  });
});
