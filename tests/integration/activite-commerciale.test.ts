import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { affaires, memberships, notifications, permissions, projets, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { rappelerActivite } from "@/modules/activite-commerciale/rappels";
import { OBJECTIFS_DEPART } from "@/modules/activite-commerciale/regles";
import {
  accepterPassationPour,
  affairesAPasser,
  chiffresSemaine,
  cloreParcoursPour,
  cocherEtapePour,
  commerciauxSuivis,
  convertirReperePour,
  ecarterReperePour,
  enregistrerRapportPour,
  fixerObjectifsPour,
  journalDe,
  listerParcours,
  listerPassations,
  listerReperes,
  marquerVuPour,
  noterActivitePour,
  objectifsDe,
  ouvrirParcoursPour,
  rapportParId,
  rapportsTransmis,
  renvoyerPassationPour,
  repererChantierPour,
  transmettrePassationPour,
} from "@/modules/activite-commerciale/requetes";
import { enregistrerCommercialDans } from "@/modules/commerciaux/creation";
import { changerEtapePour, realiserSuiviPour, suivisAFaire } from "@/modules/crm/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

vi.mock("next/server", () => ({ after: (f: () => unknown) => f() }));

const LUNDI = "2026-12-28";
const JOUR = "2026-12-29";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let gerant: string;
let vendeur: string;
let conducteur: string;
let commercial: { id: string; nom: string; userId: string | null };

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

const semaine = () => chiffresSemaine(org, commercial, LUNDI);
const titres = async (userId: string) => (await db.select({ t: notifications.titre }).from(notifications).where(eq(notifications.userId, userId))).map((n) => n.t);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  gerant = await membre("Gérance", ["commercial.prospection.planifier", "commercial.prospection.superviser"]);
  vendeur = await membre("Vendeur", ["commercial.prospection.planifier"]);
  conducteur = await membre("Conducteur", ["projet.consulter"]);
  await db.transaction((tx) => enregistrerCommercialDans(tx, org, null, { nom: "Vendeur", base: "ca_ht", tauxBp: 0, fixeMensuel: 0, objectifMensuel: 0, userId: vendeur }, gerant));
  [commercial] = await commerciauxSuivis(org);
});
afterAll(async () => fermer());

describe("activité commerciale sur une vraie base", () => {
  let repere: string;
  let affaire: string;

  it("compte les activités faites, pas celles prévues", async () => {
    expect(commercial.userId).toBe(vendeur);
    repere = (await repererChantierPour(org, vendeur, { intitule: "Immeuble R+4", source: "permis_construire", stade: "permis_obtenu", repereLe: JOUR, maitreOuvrage: "SCI Lagune", montantEstime: 80_000_000, commercialId: commercial.id } as never, JOUR)).id;
    await expect(noterActivitePour(org, vendeur, { jour: JOUR, canal: "visite_chantier", objet: "Relevé", compteRendu: "Vu." }, JOUR)).rejects.toThrow(/avec qui|chantier/);
    await expect(noterActivitePour(org, vendeur, { jour: "2026-12-28", canal: "appel", objet: "Point", interlocuteur: "Le client" }, JOUR)).rejects.toThrow(/compte rendu/);
    await noterActivitePour(org, vendeur, { jour: JOUR, canal: "visite_chantier", objet: "Relevé technique", compteRendu: "Fouilles en cours.", repereId: repere }, JOUR);
    await noterActivitePour(org, vendeur, { jour: JOUR, canal: "rendez_vous", objet: "Présentation", compteRendu: "Intéressé.", interlocuteur: "Cabinet", metier: "Architecte" }, JOUR);
    await noterActivitePour(org, vendeur, { jour: "2026-12-30", heure: "10:00", canal: "appel", objet: "Rappeler", interlocuteur: "Le maître d'ouvrage" }, JOUR);
    const c = await semaine();
    expect(c).toMatchObject({ visitesChantier: 1, rendezVous: 1, rdvPrescripteurs: 1, appels: 0, opportunites: 1 });
    const journal = await journalDe(org, vendeur, LUNDI, "2027-01-03");
    expect(journal.map((l) => l.statut).sort()).toEqual(["prevue", "realisee", "realisee"]);
    expect(await journalDe(org, gerant, LUNDI, "2027-01-03")).toEqual([]);
  });

  it("un suivi sans client, réalisé, entre dans les chiffres", async () => {
    const [prevu] = await suivisAFaire(org, "2026-12-30");
    // La fiche client ne liste que ses clients : ce suivi-là vit au journal.
    expect(prevu).toBeUndefined();
    const ligne = (await journalDe(org, vendeur, LUNDI, "2027-01-03")).find((l) => l.statut === "prevue")!;
    await realiserSuiviPour(org, vendeur, ligne.id, "Offre attendue vendredi.", "2026-12-30");
    expect((await semaine()).appels).toBe(1);
  });

  it("objectifs : ceux de la feuille de route, puis ceux de la Gérance à partir de sa semaine", async () => {
    expect((await objectifsDe(org, commercial.id, LUNDI)).objectifs).toEqual(OBJECTIFS_DEPART);
    await fixerObjectifsPour(org, gerant, commercial.id, LUNDI, { ...OBJECTIFS_DEPART, devis: 5 });
    await fixerObjectifsPour(org, gerant, commercial.id, LUNDI, { ...OBJECTIFS_DEPART, devis: 4 });
    expect((await objectifsDe(org, commercial.id, "2027-01-11")).objectifs.devis).toBe(4);
    expect((await objectifsDe(org, commercial.id, "2026-12-21")).objectifs.devis).toBe(OBJECTIFS_DEPART.devis);
  });

  it("veille : converti une seule fois, l'affaire ne recompte pas l'opportunité", async () => {
    const { affaireId, numero } = await convertirReperePour(org, vendeur, repere, { tiersId: null, creerClient: true }, JOUR);
    affaire = affaireId;
    expect(numero).toMatch(/^AFF-/);
    await expect(convertirReperePour(org, vendeur, repere, { tiersId: null, creerClient: true }, JOUR)).rejects.toThrow();
    await expect(ecarterReperePour(org, vendeur, repere, "trop tard")).rejects.toThrow();
    const [r] = await listerReperes(org);
    expect([r.statut, r.affaireNumero, r.commercial]).toEqual(["converti", numero, "Vendeur"]);
  });

  it("rappels du vendredi : le commercial à 15 h, la Gérance après 16 h 30, une fois chacun", async () => {
    // L'entreprise vit à l'heure d'Abidjan, qui est l'UTC.
    expect(await rappelerActivite(org, new Date("2027-01-01T14:00:00Z"))).toBe(0);
    expect(await rappelerActivite(org, new Date("2027-01-01T15:05:00Z"))).toBe(1);
    expect(await rappelerActivite(org, new Date("2027-01-01T15:20:00Z"))).toBe(0);
    expect((await titres(vendeur)).some((t) => t.includes("rapport de la semaine"))).toBe(true);
    expect(await rappelerActivite(org, new Date("2027-01-01T17:00:00Z"))).toBe(1);
    expect(await rappelerActivite(org, new Date("2027-01-02T09:00:00Z"))).toBe(0);
    expect((await titres(gerant)).some((t) => t.includes("non transmis"))).toBe(true);
  });

  it("rapport : chiffres figés à la transmission, clos une fois vu", async () => {
    const options = { transmettre: true, aTemps: true, aujourdhui: "2027-01-01" };
    expect(await rapportsTransmis(org, null)).toEqual([]);
    await expect(enregistrerRapportPour(org, vendeur, commercial.id, LUNDI, { faitsMarquants: "" } as never, options)).rejects.toThrow(/faits marquants/);
    const { id, numero } = await enregistrerRapportPour(org, vendeur, commercial.id, LUNDI, { faitsMarquants: "Un chantier R+4 détecté.", difficultes: null, semaineProchaine: null }, options);
    expect(numero).toBe("RAC-2026-00001");
    await noterActivitePour(org, vendeur, { jour: "2027-01-02", canal: "appel", objet: "Après coup", compteRendu: "Oublié.", interlocuteur: "X" }, "2027-01-02");
    expect((await semaine()).appels).toBe(2);
    expect((await rapportParId(org, id))?.chiffres?.appels).toBe(1);
    expect((await rapportParId(org, id))?.objectifs?.devis).toBe(4);
    await marquerVuPour(org, gerant, id, "Bien, continue.");
    await expect(enregistrerRapportPour(org, vendeur, commercial.id, LUNDI, { faitsMarquants: "Autre" } as never, options)).rejects.toThrow(/vu/);
    expect(await rapportParId(newId(), id)).toBeNull();
  });

  it("intégration : le commercial coche ses actions, la Gérance ses livrables", async () => {
    await ouvrirParcoursPour(org, gerant, commercial.id, LUNDI);
    await expect(ouvrirParcoursPour(org, gerant, commercial.id, LUNDI)).rejects.toThrow();
    const [p] = await listerParcours(org, commercial.id);
    const action = p.etapes.findIndex((e) => e.type === "action");
    const livrable = p.etapes.findIndex((e) => e.type === "livrable");
    const lui = { userId: vendeur, nom: "Vendeur", commercialId: commercial.id, superviser: false };
    await cocherEtapePour(org, lui, p.id, action, true, JOUR);
    await expect(cocherEtapePour(org, lui, p.id, livrable, true, JOUR)).rejects.toThrow();
    await cocherEtapePour(org, { userId: gerant, nom: "Gérance", commercialId: null, superviser: true }, p.id, livrable, true, JOUR);
    expect((await listerParcours(org, commercial.id))[0].etapes.filter((e) => e.faitLe).length).toBe(2);
    await cloreParcoursPour(org, gerant, p.id, "Autonome.");
    await expect(cocherEtapePour(org, lui, p.id, action, false, JOUR)).rejects.toThrow();
  });

  it("passation : renvoyée, complétée, puis acceptée, le chantier s'ouvre une seule fois", async () => {
    const dossier = { destinataireUserId: conducteur, perimetre: "Gros œuvre du R+4", piecesFournies: [] as string[] };
    await expect(transmettrePassationPour(org, vendeur, affaire, dossier, JOUR)).rejects.toThrow(/gagnée/);
    await changerEtapePour(org, vendeur, affaire, "gagnee");
    expect((await affairesAPasser(org)).map((x) => x.id)).toEqual([affaire]);
    await expect(transmettrePassationPour(org, vendeur, affaire, { ...dossier, destinataireUserId: vendeur }, JOUR)).rejects.toThrow(/conduira/);
    const { id, numero } = await transmettrePassationPour(org, vendeur, affaire, dossier, JOUR);
    expect(numero).toBe("PAS-2026-00001");
    expect(await affairesAPasser(org)).toEqual([]);
    const lui = { userId: conducteur, gererProjets: false };
    await expect(accepterPassationPour(org, { userId: vendeur, gererProjets: false }, id)).rejects.toThrow(/autre conducteur/);
    await renvoyerPassationPour(org, lui, id, "Il manque les plans.");
    await expect(accepterPassationPour(org, lui, id)).rejects.toThrow(/déjà traité/);
    await transmettrePassationPour(org, vendeur, affaire, { ...dossier, debutPrevu: "2027-01-11" }, JOUR);
    const { projetId } = await accepterPassationPour(org, lui, id);
    await expect(accepterPassationPour(org, lui, id)).rejects.toThrow(/déjà traité/);
    const [p] = await db.select().from(projets).where(eq(projets.organizationId, org));
    const [a] = await db.select().from(affaires).where(eq(affaires.id, affaire));
    expect([p.id, p.nom, p.clientId, p.debut]).toEqual([projetId, "Immeuble R+4", a.tiersId, "2027-01-11"]);
    expect((await listerPassations(org))[0].statut).toBe("acceptee");
    expect((await semaine()).affairesGagnees).toBeGreaterThanOrEqual(0);
  });
});
