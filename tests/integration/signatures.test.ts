import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq, sql } from "drizzle-orm";
import { degrees, PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { lireFichier } from "@/lib/stockage";
import { archives } from "@/modules/archives/schema";
import { creerDocumentPour } from "@/modules/documents/creation";
import { listerDemandesSignature } from "@/modules/documents/requetes";
import { demandesSignature, evenementsSignature, signataires } from "@/modules/documents/schema";
import {
  annulerDemandeDans,
  aSignerPar,
  corrigerSignataireDans,
  detailDemande,
  empreinteDe,
  enregistrerPreparationDans,
  envoyerDemandeDans,
  ouvrirDemandePour,
  ouvrirPourSigner,
  produireFinal,
  prolongerDemandeDans,
  refuserPour,
  renouvelerCodeDans,
  signatureGardee,
  signerPour,
  type Acces,
  type Preparation,
} from "@/modules/documents/signatures/donnees";
import { relancerSignaturesPour } from "@/modules/documents/signatures/relances";
import type { Zone } from "@/modules/documents/signatures/regles";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let auteur: string;
let awa: string;
let intrus: string;
const dossier = mkdtempSync(join(tmpdir(), "signatures-"));
const TRACE = "M100 300 L150 250 L200 220 L260 240 L300 300 L340 260 L380 200 M420 310 L470 280 L520 260";
const origine = { adresseIp: "196.0.0.1", appareil: "Mozilla/5.0 (Linux; Android 14) Chrome/130" };

async function compte(nom: string): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  return userId;
}

beforeAll(async () => {
  process.env.STOCKAGE_LOCAL = dossier;
  process.env.AUTH_SECRET ??= "secret-d-essai-de-trente-deux-caracteres";
  process.env.DATABASE_URL ??= "postgres://essai";
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  auteur = await compte("Auteur");
  awa = await compte("Awa Koné");
  intrus = await compte("Intrus");
});
afterAll(async () => {
  await fermer();
  rmSync(dossier, { recursive: true, force: true });
});

const gere = () => ({ userId: auteur, nom: "Auteur", administre: false });
const saisie = { mode: "dessinee" as const, signature: TRACE, paraphe: null, mentions: {} };

/** Deux signataires : Awa depuis son compte, puis un prestataire par lien et code. */
async function demande(plus: Partial<Preparation> = {}) {
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  pdf.addPage([595, 842]).setRotation(degrees(90));
  const contenu = new Uint8Array(await pdf.save()).buffer;
  const doc = await creerDocumentPour(org, { nom: "Contrat de prestation", fichier: { nom: "contrat.pdf", typeMime: "application/pdf", contenu } }, auteur);
  const { id } = await ouvrirDemandePour(org, doc.id, gere());
  const [a, b] = [newId(), newId()];
  const z = (signataireId: string, page: number, x: number): Zone => ({ id: newId(), signataireId, type: "signature", page, x, y: 8000, largeur: 3000, hauteur: 900 });
  const preparation: Preparation = {
    mode: "sequentiel",
    expireLe: new Date(Date.now() + 5 * 86_400_000),
    relanceJours: 2,
    codeSecurite: true,
    message: null,
    signataires: [
      { id: a, nom: "Nom envoyé par le navigateur", fonction: null, userId: awa, email: null, telephone: null },
      { id: b, nom: "Yao Kouassi", fonction: "Gérant", userId: null, email: null, telephone: "+2250700000000" },
    ],
    zones: [z(a, 1, 500), z(b, 1, 6000), z(b, 2, 500)],
    ...plus,
  };
  await db.transaction((tx) => enregistrerPreparationDans(tx, org, id, preparation, gere()));
  const { invites } = await db.transaction((tx) => envoyerDemandeDans(tx, org, id, gere()));
  const detail = (await detailDemande(org, id, gere()))!;
  const externe = detail.equipe.find((s) => s.id === b)!;
  return {
    id,
    a,
    b,
    invites,
    parCompte: { par: "compte", organizationId: org, userId: awa, signataireId: a } as Acces,
    parLien: (code: string | null = externe.code): Acces => ({ par: "lien", jeton: externe.jeton!, code }),
    code: externe.code!,
  };
}

describe("demande de signature", () => {
  it("passe de l'un à l'autre, puis produit le PDF signé, son certificat et son archive", async () => {
    const d = await demande();
    expect(d.invites).toEqual([d.a]);
    expect(d.code).toMatch(/^\d{6}$/);
    expect((await aSignerPar(org, awa)).map((x) => x.signataireId)).toContain(d.a);

    // Le prestataire n'a pas encore la main : ni document, ni signature.
    expect(await ouvrirPourSigner(d.parLien(), origine)).toMatchObject({ empechement: "attente", url: null });
    await expect(signerPour(d.parLien(), saisie, false, origine)).rejects.toThrow(/votre tour/);

    // Le nom d'un compte vient du compte.
    expect(await ouvrirPourSigner(d.parCompte, origine)).toMatchObject({ empechement: null, nom: "Awa Koné", gardee: null });
    const premiere = await signerPour(d.parCompte, saisie, true, origine);
    expect(premiere).toMatchObject({ complete: false, invites: [d.b] });
    expect((await signatureGardee(org, awa))?.signature).toBe(TRACE);
    await expect(signerPour(d.parCompte, saisie, false, origine)).rejects.toThrow(/déjà signé/);

    const vue = await ouvrirPourSigner(d.parLien(), origine);
    expect(vue.zones).toHaveLength(2);
    expect(vue.marques.map((m) => m.nom)).toEqual(["Awa Koné"]);
    expect(vue.gardee).toBeNull();
    expect(await signerPour(d.parLien(), { ...saisie, mode: "tapee", signature: "Yao Kouassi" }, false, origine)).toMatchObject({ complete: true });

    // Deux productions au même moment : un seul fichier fait foi.
    const [x, y] = await Promise.all([produireFinal(org, d.id), produireFinal(org, d.id)]);
    expect(x).toBe(y);
    const [ligne] = await db.select().from(demandesSignature).where(eq(demandesSignature.id, d.id));
    const final = (await lireFichier(x!))!;
    expect(empreinteDe(final)).toBe(ligne.empreinteFinal);
    expect((await PDFDocument.load(final)).getPageCount()).toBeGreaterThan(2);
    const [archive] = await db.select().from(archives).where(eq(archives.numero, ligne.archiveNumero!));
    expect(archive).toMatchObject({ userId: auteur, dossier: "Documents signés", empreinte: ligne.empreinteFinal });

    const types = (await db.select({ type: evenementsSignature.type }).from(evenementsSignature).where(eq(evenementsSignature.demandeId, d.id)).orderBy(evenementsSignature.createdAt)).map((e) => e.type);
    expect(types).toEqual(["creation", "envoi", "consultation", "signature", "consultation", "signature", "achevement"]);
  });

  it("ne laisse personne signer à la place d'un autre, ni lire une demande qui ne le regarde pas", async () => {
    const d = await demande();
    await expect(signerPour({ par: "compte", organizationId: org, userId: intrus, signataireId: d.a }, saisie, false, origine)).rejects.toThrow(/plus valable/);
    await expect(signerPour({ par: "compte", organizationId: org, userId: awa, signataireId: d.b }, saisie, false, origine)).rejects.toThrow(/plus valable/);
    expect(await detailDemande(org, d.id, { userId: intrus, nom: "Intrus", administre: false })).toBeNull();
    const vuParAwa = await detailDemande(org, d.id, { userId: awa, nom: "Awa", administre: false });
    expect(vuParAwa?.equipe.every((s) => s.code === null && s.jeton === null)).toBe(true);
    const listees = async (userId: string) => (await listerDemandesSignature(org, { userId, administre: false })).map((l) => l.id);
    expect(await listees(intrus)).toEqual([]);
    expect(await listees(awa)).toContain(d.id);
    await expect(db.transaction((tx) => annulerDemandeDans(tx, org, d.id, "pour voir", { userId: intrus, nom: "Intrus", administre: false }))).rejects.toThrow(/introuvable/);
  });

  it("bloque après cinq codes faux, même avec le bon, jusqu'au nouveau code", async () => {
    const d = await demande({ mode: "parallele" });
    await expect(ouvrirPourSigner(d.parLien(null), origine)).rejects.toThrow(/six chiffres/);
    const faux = d.code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await expect(ouvrirPourSigner(d.parLien(faux), origine)).rejects.toThrow(/incorrect/);
    await expect(ouvrirPourSigner(d.parLien(faux), origine)).rejects.toThrow(/Trop d'essais/);
    await expect(ouvrirPourSigner(d.parLien(), origine)).rejects.toThrow(/Trop d'essais/);
    await db.transaction((tx) => renouvelerCodeDans(tx, org, d.b, gere()));
    const code = (await detailDemande(org, d.id, gere()))!.equipe.find((s) => s.id === d.b)!.code;
    expect((await ouvrirPourSigner(d.parLien(code), origine)).empechement).toBeNull();
  });

  it("annule l'ancien lien quand les coordonnées changent", async () => {
    const d = await demande({ mode: "parallele", codeSecurite: false });
    expect((await ouvrirPourSigner(d.parLien(null), origine)).empechement).toBeNull();
    await db.transaction((tx) => corrigerSignataireDans(tx, org, d.b, { email: null, telephone: "+2250500000000" }, gere()));
    await expect(ouvrirPourSigner(d.parLien(null), origine)).rejects.toThrow(/plus valable/);
  });

  it("s'arrête pour tous au premier refus", async () => {
    const d = await demande({ mode: "parallele" });
    await refuserPour(d.parCompte, "Le montant est faux", origine);
    await expect(signerPour(d.parLien(), saisie, false, origine)).rejects.toThrow(/refusé/);
    expect(await produireFinal(org, d.id)).toBeNull();
  });

  it("relance à l'échéance choisie, une fois, puis expire et reprend après report", async () => {
    const d = await demande();
    const relances = async () => (await relancerSignaturesPour(org)).relances;
    await relances();
    await db.update(signataires).set({ inviteLe: sql`now() - interval '3 days'` }).where(eq(signataires.id, d.a));
    expect(await relances()).toBe(1);
    expect(await relances()).toBe(0);

    await db.update(demandesSignature).set({ expireLe: new Date(Date.now() - 1000) }).where(eq(demandesSignature.id, d.id));
    // Passée la date, on ne signe plus, même avant que la tâche de fond ne l'ait vu.
    await expect(signerPour(d.parCompte, saisie, false, origine)).rejects.toThrow(/date limite/);
    expect((await relancerSignaturesPour(org)).expirees).toBe(1);
    await db.transaction((tx) => prolongerDemandeDans(tx, org, d.id, new Date(Date.now() + 86_400_000), gere()));
    expect(await signerPour(d.parCompte, saisie, false, origine)).toMatchObject({ invites: [d.b] });
  });
});
