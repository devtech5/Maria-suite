import { and, eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, projets, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { affecterPour, annulerBonPour, articlesMagasin, bonPour, bonsDe, deciderBonPour, etablirBonPour, magasiniersPossibles, materielDehors, ouvrirSitePour, projetsConduits, retirerPour, sitesDe, stockDe, suitesDe } from "@/modules/magasin/requetes";
import type { SaisieBon } from "@/modules/magasin/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

/** Le parcours d'un magasin de chantier : un bon ne fait bouger le stock qu'une fois accepté par un autre. */

const JOUR = "2026-12-30";
let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let chef: string;
let awa: string;
let koffi: string;
let etranger: string;
let projet: string;
let nord: string;
let sud: string;
const articles: Record<string, string> = {};

const qui = (userId: string, superviser = false) => ({ userId, superviser });

async function compte(nom: string, cleRole: string): Promise<string> {
  const id = newId();
  await db.insert(users).values({ id, fullName: nom, email: `${id}@exemple.test` });
  let [role] = await db.select().from(roles).where(and(eq(roles.organizationId, org), eq(roles.key, cleRole)));
  if (!role) [role] = await db.insert(roles).values({ id: newId(), organizationId: org, key: cleRole, name: cleRole, isSystem: true }).returning();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId: id, roleId: role.id, status: "actif" });
  return id;
}

const reste = async (siteId: string, article: string) => (await stockDe(org, (await sitesDe(org)).filter((s) => s.id === siteId))).find((l) => l.id === articles[article])?.reste ?? 0;
const etablir = (auteur: string, siteId: string, nature: string, lignes: [string, string, string?][], plus: Partial<SaisieBon> = {}) =>
  etablirBonPour(org, qui(auteur), { siteId, nature, jour: JOUR, tiersNom: "Équipe maçonnerie", lignes: lignes.map(([a, quantite, etat]) => ({ articleId: articles[a], quantite, etat })), ...plus }, JOUR);
const accepter = (id: string, par = chef) => deciderBonPour(org, qui(par), id, { accepter: true });

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  [chef, awa, koffi, etranger] = [await compte("Chef", "chef_projet"), await compte("Awa", "magasinier"), await compte("Koffi", "magasinier"), await compte("Autre chef", "chef_projet")];
  projet = newId();
  await db.insert(projets).values({ id: projet, organizationId: org, code: "CH-001", nom: "Résidence", responsableUserId: chef, statut: "en_cours" });
  const ouvrir = (nom: string, magasiniers: string[]) => ouvrirSitePour(org, qui(chef), { projetId: projet, nom, localite: "Bingerville", magasiniers });
  nord = (await ouvrir("Nord", [awa])).id;
  sud = (await ouvrir("Sud", [koffi])).id;
  const depart = await etablirBonPour(
    org,
    qui(awa),
    {
      siteId: nord,
      nature: "inventaire",
      jour: JOUR,
      motif: "Stock du premier jour",
      lignes: [
        { articleId: "nouveau", designation: "Ciment", unite: "piece", quantite: "100", materiel: "non" },
        { articleId: "nouveau", designation: "Bétonnière", unite: "piece", quantite: "3", materiel: "oui" },
      ],
    },
    JOUR,
  );
  for (const a of await articlesMagasin(org)) articles[a.designation] = a.id;
  expect(await reste(nord, "Ciment")).toBe(0);
  await accepter(depart.id);
}, 120_000);
afterAll(() => fermer());

describe("sites et magasiniers", () => {
  it("affecte plusieurs magasiniers à un site, et plusieurs sites à un magasinier", async () => {
    expect((await magasiniersPossibles(org)).map((m) => m.userId).sort()).toEqual([awa, koffi].sort());
    await affecterPour(org, qui(chef), nord, koffi);
    const sites = await sitesDe(org);
    expect(sites.find((s) => s.id === nord)?.magasiniers.map((m) => m.userId).sort()).toEqual([awa, koffi].sort());
    expect(sites.filter((s) => s.magasiniers.some((m) => m.userId === koffi))).toHaveLength(2);
    await retirerPour(org, qui(chef), nord, koffi);
  });

  it("réserve ces gestes à qui conduit le projet", async () => {
    await expect(affecterPour(org, qui(awa), nord, koffi)).rejects.toThrow();
    await expect(ouvrirSitePour(org, qui(etranger), { projetId: projet, nom: "Est", localite: "", magasiniers: [] })).rejects.toThrow();
    expect(await projetsConduits(org, qui(etranger))).toEqual([]);
  });
});

describe("bons et acceptation", () => {
  it("ne bouge le stock qu'à l'acceptation, jamais par l'auteur", async () => {
    expect(await reste(nord, "Ciment")).toBe(100_000);
    const b = await etablir(awa, nord, "chantier", [["Ciment", "20"]]);
    expect(b.numero).toMatch(/^BS-2026-\d{5}$/);
    expect(await reste(nord, "Ciment")).toBe(100_000);
    await expect(accepter(b.id, awa)).rejects.toThrow("Vous avez établi ce bon");
    await expect(accepter(b.id, etranger)).rejects.toThrow("introuvable");
    await accepter(b.id);
    expect(await reste(nord, "Ciment")).toBe(80_000);
    await expect(accepter(b.id)).rejects.toThrow("déjà décidé");
    const cloche = await db.select({ u: notifications.userId }).from(notifications).where(like(notifications.corps, `%${b.numero}%`));
    expect(new Set(cloche.map((n) => n.u))).toEqual(new Set([chef]));
  });

  it("accepte moins avec une raison, puis annule en rendant le stock", async () => {
    const avant = await reste(nord, "Ciment");
    const b = await etablir(awa, nord, "chantier", [["Ciment", "10"]]);
    const [ligne] = (await bonPour(org, [nord], b.id))!.lignes;
    await expect(deciderBonPour(org, qui(chef), b.id, { accepter: true, quantites: { [ligne.id]: 8000 } })).rejects.toThrow("pourquoi");
    await deciderBonPour(org, qui(chef), b.id, { accepter: true, note: "2 sacs non pris", quantites: { [ligne.id]: 8000 } });
    expect(await reste(nord, "Ciment")).toBe(avant - 8000);
    await expect(annulerBonPour(org, qui(awa), b.id, "erreur")).rejects.toThrow();
    await annulerBonPour(org, qui(chef), b.id, "Erreur de site");
    expect(await reste(nord, "Ciment")).toBe(avant);
  });

  it("refuse avec un motif, sans toucher au stock", async () => {
    const avant = await reste(nord, "Ciment");
    const b = await etablir(awa, nord, "chantier", [["Ciment", "5"]]);
    await expect(deciderBonPour(org, qui(chef), b.id, { accepter: false })).rejects.toThrow("pourquoi");
    await deciderBonPour(org, qui(chef), b.id, { accepter: false, note: "Pas prévu" });
    expect(await reste(nord, "Ciment")).toBe(avant);
  });

  it("n'écrit que dans les sites qu'on tient, et ne montre que les siens", async () => {
    await expect(etablir(koffi, nord, "chantier", [["Ciment", "1"]])).rejects.toThrow("ne tenez pas");
    expect(await bonsDe(org, [sud])).toEqual([]);
    expect(await bonPour(org, [sud], (await bonsDe(org, [nord]))[0].id)).toBeNull();
    await expect(etablir(awa, nord, "chantier", [["Ciment", "1"]], { jour: "2026-12-31" })).rejects.toThrow("à venir");
  });
});

describe("matériel prêté", () => {
  it("se rend en plusieurs fois ; le hors service solde le prêt sans rentrer en rayon", async () => {
    const pret = await etablir(awa, nord, "pret", [["Bétonnière", "3"]], { retourPrevu: JOUR });
    await accepter(pret.id);
    expect(await reste(nord, "Bétonnière")).toBe(0);
    await expect(etablir(awa, nord, "retour", [["Bétonnière", "4", "bon"]], { bonOrigineId: pret.id })).rejects.toThrow("à rendre");
    const r1 = await etablir(awa, nord, "retour", [["Bétonnière", "2", "bon"]], { bonOrigineId: pret.id });
    expect((await materielDehors(org, [nord]))[0]).toMatchObject({ enAttente: 2000, reste: 1000, rendu: 0 });
    await accepter(r1.id);
    await expect(annulerBonPour(org, qui(chef), pret.id, "erreur")).rejects.toThrow("déjà rendu");
    const r2 = await etablir(awa, nord, "retour", [["Bétonnière", "1", "hors_service"]], { bonOrigineId: pret.id });
    await accepter(r2.id);
    expect(await materielDehors(org, [nord])).toEqual([]);
    expect(await reste(nord, "Bétonnière")).toBe(2000);
  });
});

describe("envoi vers un autre site", () => {
  const envoyer = async () => {
    const b = await etablir(awa, nord, "transfert", [["Ciment", "10"]], { autreSiteId: sud });
    await accepter(b.id);
    return { envoi: b, arrivee: (await suitesDe(org, b.id))[0] };
  };

  it("sort d'un site, puis entre dans l'autre quand son magasinier l'accepte", async () => {
    const avant = await reste(nord, "Ciment");
    const { envoi, arrivee } = await envoyer();
    expect([await reste(nord, "Ciment"), await reste(sud, "Ciment")]).toEqual([avant - 10_000, 0]);
    await accepter(arrivee.id, koffi);
    expect(await reste(sud, "Ciment")).toBe(10_000);
    await expect(annulerBonPour(org, qui(chef), envoi.id, "erreur")).rejects.toThrow("sens inverse");
  });

  it("revient au site de départ si l'arrivée est refusée", async () => {
    const avant = [await reste(nord, "Ciment"), await reste(sud, "Ciment")];
    const { arrivee } = await envoyer();
    await deciderBonPour(org, qui(koffi), arrivee.id, { accepter: false, note: "Sacs mouillés" });
    expect([await reste(nord, "Ciment"), await reste(sud, "Ciment")]).toEqual(avant);
  });

  it("s'annule tant que l'arrivée attend", async () => {
    const avant = await reste(nord, "Ciment");
    const { envoi, arrivee } = await envoyer();
    await annulerBonPour(org, qui(chef), envoi.id, "Camion en panne");
    expect(await reste(nord, "Ciment")).toBe(avant);
    expect((await bonPour(org, [sud], arrivee.id))?.statut).toBe("annule");
  });
});
