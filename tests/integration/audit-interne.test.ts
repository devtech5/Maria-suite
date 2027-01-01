import { eq } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import * as t from "@/db/schema";
import { newId } from "@/lib/ids";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

import { ouvrirBaseDeTest } from "./base";
import { semerActivite } from "./semences-tableaux";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "" }) }));

const { detecter } = await import("@/modules/audit-interne/detection");
const r = await import("@/modules/audit-interne/requetes");
const { CONTROLES } = await import("@/modules/audit-interne/regles");

const J = jourLocal(new Date());
let db: typeof Db;
let fermer: () => Promise<void>;
let pleine: string;
let vide: string;
let agent: string;
let chef: string;

const constat = async (cle: string, org = pleine) => (await r.constatsDe(org, J, [cle]))[0];
const libelles = async (cle: string) => (await constat(cle)).cibles.map((c) => c.libelle);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  [pleine, vide, agent, chef] = [newId(), newId(), newId(), newId()];
  await db.insert(t.organizations).values([{ id: pleine, name: "Pleine", slug: "pleine", createdAt: new Date("2021-01-01T00:00:00Z") }, { id: vide, name: "Vide", slug: "vide" }]);
  await db.insert(t.users).values([{ id: agent, fullName: "Agent Un", email: "agent@exemple.test" }, { id: chef, fullName: "Cheffe Deux", email: "chef@exemple.test" }]);
  for (const [userId, key] of [[agent, "comptable"], [chef, "responsable_informatique"]] as const) {
    const roleId = newId();
    await db.insert(t.roles).values({ id: roleId, organizationId: pleine, key, name: key });
    await db.insert(t.memberships).values({ organizationId: pleine, roleId, userId, status: "actif" });
  }
  await semerActivite(db, pleine, agent);
});
afterAll(async () => fermer());

describe("les contrôles", () => {
  it("se lisent tous, sans panne, dans une entreprise vide comme remplie", async () => {
    for (const org of [vide, pleine]) {
      const lues = await detecter(org, J);
      expect([...lues].filter(([, l]) => l === null).map(([cle]) => cle)).toEqual([]);
      expect(lues.size).toBe(CONTROLES.length);
      for (const [cle, l] of lues) {
        expect(Number.isSafeInteger(l!.examines), cle).toBe(true);
        expect(new Set(l!.cibles.map((c) => c.cle)).size, `clés uniques : ${cle}`).toBe(l!.cibles.length);
        for (const c of l!.cibles) expect(c.montant === undefined || c.montant === null || Number.isSafeInteger(c.montant), cle).toBe(true);
      }
    }
  });
  it("ne disent pas « conforme » quand il n'y a rien à examiner", async () => {
    for (const cle of ["bon_sans_preuve", "salaries_sans_cnps", "trou_numerotation", "caisse_negative"]) expect((await constat(cle, vide)).etat, cle).toBe("rien");
  });
});

describe("ce que l'audit relève sur les pièces", () => {
  const o = () => ({ organizationId: pleine });
  let caisse: string;
  let employe: string;

  beforeAll(async () => {
    [caisse] = (await db.select({ id: t.comptesTresorerie.id }).from(t.comptesTresorerie).where(eq(t.comptesTresorerie.nature, "caisse"))).map((c) => c.id);
    const bon = { ...o(), caisseId: caisse, nature: "fournitures" as const, demandeParUserId: agent, approuveParUserId: chef, approuveLe: new Date(), statut: "decaisse" as const, decaisseLe: new Date(`${ajouterJours(J, -10)}T10:00:00Z`), ecriture: "X", motif: "Ciment" };
    await db.insert(t.bonsCaisse).values([
      { ...bon, numero: "T-1", beneficiaire: "Quincaillerie Delta", montant: 150_000, justificatifChemin: "essai/a.pdf" },
      { ...bon, numero: "T-2", beneficiaire: "quincaillerie delta ", montant: 150_000, approuveParUserId: agent },
      { ...bon, numero: "T-3", beneficiaire: "Transport Echo", montant: 250_000, motif: "Camion" },
      { ...bon, numero: "T-4", beneficiaire: "Transport Foxtrot", montant: 250_001, motif: "Grue" },
    ]);
    employe = newId();
    await db.insert(t.employees).values({ ...o(), id: employe, matricule: "T9", nom: "Agent Parti", poste: "Agent", debut: "2024-02-01", contrat: "cdd", fin: ajouterJours(J, -5), salaireBase: 60_000, numeroCnps: "123" });
    await db.insert(t.ecritures).values({ ...o(), id: caisse, journal: "OD", numero: "T-E", exercice: J.slice(0, 4), dateEcriture: J, libelle: "Sortie", origine: "saisie", pieceNumero: "T-E" });
    await db.insert(t.lignesEcriture).values([
      { ...o(), ecritureId: caisse, compte: "471", libelleCompte: "Attente", debit: 900_000_000 },
      { ...o(), ecritureId: caisse, compte: "571", libelleCompte: "Caisse", credit: 900_000_000 },
    ]);
  });

  it("les espèces : au-dessus du plafond, et coupées en morceaux le même jour", async () => {
    const hauts = await libelles("especes_plafond");
    expect(hauts).toContain("Bon de caisse T-4");
    expect(hauts).not.toContain("Bon de caisse T-3");
    expect((await constat("especes_fractionnees")).cibles.map((c) => c.montant)).toContain(300_000);
  });
  it("les bons : sans preuve, approuvés par le demandeur, en double", async () => {
    const sans = await libelles("bon_sans_preuve");
    expect(sans).toContain("Bon T-2 : Ciment");
    expect(sans).not.toContain("Bon T-1 : Ciment");
    expect(await libelles("meme_personne")).toContain("Bon de caisse T-2 : Ciment");
    expect((await libelles("meme_personne")).join()).not.toContain("T-1");
    expect((await libelles("doublon")).some((l) => l.includes("T-1") && l.includes("T-2"))).toBe(true);
  });
  it("le personnel : numéro CNPS, contrat échu, salaire sous le minimum", async () => {
    expect(await libelles("salaries_sans_cnps")).toContain("Agent Deux");
    expect(await libelles("salaries_sans_cnps")).not.toContain("Agent Parti");
    expect(await libelles("terme_depasse")).toEqual(["Agent Parti"]);
    expect(await libelles("sous_smig")).toEqual(["Agent Parti"]);
  });
  it("la caisse créditrice et le compte d'attente", async () => {
    expect((await constat("caisse_negative")).etat).toBe("a_corriger");
    expect((await constat("compte_attente")).montant).toBe(900_000_000);
  });
  it("une facture supprimée laisse un trou, avec le nom du client", async () => {
    await db.update(t.piecesCommerciales).set({ deletedAt: new Date() }).where(eq(t.piecesCommerciales.numero, "Z-facture-2"));
    expect((await constat("trou_numerotation")).cibles).toMatchObject([{ cle: "Z-facture-2", detail: "supprimée, Client Bravo" }]);
  });
  it("le compte d'une personne partie, tant qu'il reste ouvert", async () => {
    expect(await libelles("compte_orphelin")).toEqual([]);
    await db.update(t.employees).set({ actif: false }).where(eq(t.employees.userId, agent));
    expect(await libelles("compte_orphelin")).toEqual(["Agent Un"]);
    await db.update(t.employees).set({ actif: true }).where(eq(t.employees.userId, agent));
  });
  it("les montants et les noms d'une entreprise ne sortent pas chez l'autre", async () => {
    for (const c of await r.constatsDe(vide, J)) for (const x of c.cibles) expect(`${x.libelle} ${x.detail}`).not.toMatch(/Agent|Client|T-\d/);
  });
});

describe("justifier, confier, arrêter", () => {
  const acteur = () => ({ userId: chef, auditer: true });
  it("une justification retire l'élément, et se reprend", async () => {
    const { cibles } = await constat("terme_depasse");
    await expect(r.justifierPour(pleine, chef, "terme_depasse", cibles[0].cle, "ok", J)).rejects.toThrow("phrase");
    await expect(r.justifierPour(pleine, chef, "terme_depasse", "inconnu", "Renouvelé par écrit", J)).rejects.toThrow("plus relevé");
    await r.justifierPour(pleine, chef, "terme_depasse", cibles[0].cle, "Renouvelé par écrit", J);
    const apres = await constat("terme_depasse");
    expect([apres.etat, apres.justifiees[0]]).toMatchObject(["conforme", { motif: "Renouvelé par écrit", par: "Cheffe Deux" }]);
    await r.retirerJustificationPour(pleine, chef, "terme_depasse", cibles[0].cle);
    expect((await constat("terme_depasse")).etat).toBe("a_corriger");
    await r.justifierPour(pleine, chef, "terme_depasse", cibles[0].cle, "Avenant signé et classé", J);
    expect((await constat("terme_depasse")).justifiees).toHaveLength(1);
  });

  it("une correction déclarée faite persiste tant que la pièce n'a pas changé", async () => {
    await r.creerCorrectionPour(pleine, chef, { sujet: "sous_smig", texte: "Revoir le salaire", responsableUserId: agent, echeance: ajouterJours(J, 5) });
    const sienne = { userId: agent, auditer: false };
    const [c] = await r.correctionsDe(pleine, sienne, J);
    expect([c.numero.slice(0, 4), c.verification]).toEqual(["COR-", "en_cours"]);
    await expect(r.repondreCorrectionPour(pleine, sienne, c.id, "abandonnee", "Non merci")).rejects.toThrow("tient l'audit");
    await expect(r.repondreCorrectionPour(pleine, { userId: newId(), auditer: false }, c.id, "faite", null)).rejects.toThrow("introuvable");
    await expect(r.repondreCorrectionPour(vide, acteur(), c.id, "faite", null)).rejects.toThrow("introuvable");
    await r.repondreCorrectionPour(pleine, sienne, c.id, "faite", null);
    expect((await r.correctionsDe(pleine, sienne, J))[0].verification).toBe("persiste");
    await db.update(t.employees).set({ salaireBase: 90_000 }).where(eq(t.employees.nom, "Agent Parti"));
    expect((await r.correctionsDe(pleine, sienne, J))[0].verification).toBe("resolue");
    const recues = await db.select().from(t.notifications).where(eq(t.notifications.userId, agent));
    expect(recues.filter((n) => n.categorie === "audit")).toHaveLength(1);
  });

  it("une déclaration se motive, et compte dans l'audit arrêté, imprimé sur papier à en-tête", async () => {
    await expect(r.declarerPointPour(pleine, chef, "patente", "non_conforme", null, J)).rejects.toThrow("Décrivez");
    await r.declarerPointPour(pleine, chef, "patente", "non_conforme", "Second versement oublié", J);
    const { numero } = await r.arreterAuditPour(pleine, { userId: chef, nom: "Cheffe Deux" }, "Priorité à la caisse");
    await r.declarerPointPour(pleine, chef, "patente", "conforme", null, J);
    await r.arreterAuditPour(pleine, { userId: chef, nom: "Cheffe Deux" }, null);
    const [second, premier] = await r.auditsDe(pleine);
    expect([premier.numero, second.contenu.synthese.critique]).toEqual([numero, premier.contenu.synthese.critique - 1]);
    const { DocumentAudit } = await import("@/components/audit-interne/document-audit");
    const { identiteEntreprise } = await import("@/lib/identite");
    const html = renderToStaticMarkup(DocumentAudit({ identite: await identiteEntreprise(pleine), audit: premier, precedent: null }));
    for (const mot of ["Pleine", numero, "Second versement oublié", "Priorité à la caisse", "Revoir le salaire", "Avenant signé et classé", "ne garantit pas"]) expect(html, mot).toContain(mot);
    expect(renderToStaticMarkup(DocumentAudit({ identite: await identiteEntreprise(pleine), audit: second, precedent: premier }))).toContain("Réglé : La patente");
  });

  it("annonce une seule fois les points critiques, à qui tient l'audit, et une correction en retard", async () => {
    await r.creerCorrectionPour(pleine, chef, { sujet: null, texte: "Ranger les archives", responsableUserId: agent, echeance: J });
    expect(await r.rappelerAuditPour(pleine, J)).toBeGreaterThan(0);
    expect(await r.rappelerAuditPour(pleine, J)).toBe(0);
    const avant = (await db.select().from(t.alertesAudit)).length;
    expect(avant).toBeGreaterThan(0);
    const pourChef = (await db.select().from(t.notifications).where(eq(t.notifications.userId, chef))).filter((n) => n.titre.includes("critiques"));
    expect(pourChef).toHaveLength(1);
    expect((await db.select().from(t.notifications).where(eq(t.notifications.userId, agent))).some((n) => n.titre.includes("critiques"))).toBe(false);
    expect(await r.rappelerAuditPour(pleine, ajouterJours(J, 1))).toBeGreaterThan(0);
    expect((await db.select().from(t.notifications).where(eq(t.notifications.userId, agent))).some((n) => n.titre.includes("en retard"))).toBe(true);
    // Réglé, le point quitte les alertes : s'il revient, il se réannonce.
    await db.update(t.employees).set({ numeroCnps: "9" }).where(eq(t.employees.nom, "Agent Deux"));
    await r.rappelerAuditPour(pleine, ajouterJours(J, 1));
    expect((await db.select().from(t.alertesAudit).where(eq(t.alertesAudit.controle, "salaries_sans_cnps"))).length).toBe(5);
  });
});
