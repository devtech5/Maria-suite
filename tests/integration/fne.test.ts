import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { certificationsFne, piecesCommerciales, reglagesFne } from "@/db/schema";
import { annulerAvoirDans, annulerFactureClientDans, supprimerFactureClientDans } from "@/modules/facturation/correction-factures";
import { emettreDans, enregistrerBrouillonDans } from "@/modules/facturation/creation";
import { certificationImprimee, certifierPiece, enregistrerReglagesFne, leverDoute, situationFne, type SaisieReglagesFne } from "@/modules/fne/service";
import { creerTiersPour } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let client: string;
const jour = new Date().toISOString().slice(0, 10);
const REGLAGES: SaisieReglagesFne = { actif: true, environnement: "production", adresseProduction: "https://fne.dgi.gouv.ci/ws", cleTest: "", cleProduction: "cle-fictive", etablissement: "Siège", pointDeVente: "Caisse 1", regime: "RNI" };
const ENVOI = { modele: "B2B", paiement: "deferred", devise: null, cours: null } as const;
const admin = () => ({ userId: user, annule: true, administre: true });

let rang = 0;
const accepte = () =>
  vi.fn<typeof fetch>(async (url) => {
    rang += 1;
    const avoir = String(url).endsWith("/refund");
    return Response.json({ reference: `REF${rang}`, token: `https://exemple/${rang}`, balance_sticker: 50, ...(avoir ? {} : { invoice: { id: `f${rang}`, items: [{ id: `a${rang}` }] } }) }, { status: 201 });
  });

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: client } = await creerTiersPour(org, { nom: "Client fictif", nature: "entreprise", identifiantFiscal: "1234567A", telephone: "0701020304", email: "client@exemple.ci" }, user));
});
afterAll(async () => fermer());

async function facture() {
  const { id } = await db.transaction((tx) => enregistrerBrouillonDans(tx, org, { nature: "facture", clientId: client, datePiece: jour, creerServices: true, lignes: [{ articleId: null, designation: "Étude", quantite: 1000, prixUnitaireHt: 100_000 }] }, user));
  await db.transaction((tx) => emettreDans(tx, org, id, user));
  return id;
}

describe("FNE facultative", () => {
  it("éteinte par défaut : on facture, rien ne part", async () => {
    const id = await facture();
    const appel = accepte();
    expect(await situationFne(org)).toBeNull();
    await expect(certifierPiece(org, user, id, ENVOI, appel)).rejects.toThrow(/pas activée/);
    expect(appel).not.toHaveBeenCalled();
  });

  it("refuse de s'allumer sans clé ; chiffre la clé et la garde quand on ne la ressaisit pas", async () => {
    await expect(enregistrerReglagesFne(org, user, { ...REGLAGES, cleProduction: "" })).rejects.toThrow(/clé/);
    await enregistrerReglagesFne(org, user, REGLAGES);
    await enregistrerReglagesFne(org, user, { ...REGLAGES, cleProduction: "" });
    const [r] = await db.select().from(reglagesFne);
    expect(r.cleProductionChiffre).toBeTruthy();
    expect(r.cleProductionChiffre).not.toContain("cle-fictive");
  });

  it("certifie une fois, même sur deux clics, puis l'avoir ; la facture ne se supprime plus", async () => {
    const id = await facture();
    const appel = accepte();
    const deux = await Promise.allSettled([certifierPiece(org, user, id, ENVOI, appel), certifierPiece(org, user, id, ENVOI, appel)]);
    expect(deux.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(appel).toHaveBeenCalledTimes(1);
    const [url, demande] = appel.mock.calls[0];
    expect(url).toBe("https://fne.dgi.gouv.ci/ws/external/invoices/sign");
    expect(new Headers(demande?.headers).get("authorization")).toBe("Bearer cle-fictive");
    expect(await certificationImprimee(org, id)).toMatchObject({ environnement: "production", statut: "certifiee" });

    await expect(db.transaction((tx) => supprimerFactureClientDans(tx, org, id, admin()))).rejects.toThrow(/DGI/);
    const { avoir } = await db.transaction((tx) => annulerFactureClientDans(tx, org, id, "Erreur de client", admin()));
    const [a] = await db.select().from(piecesCommerciales).where(eq(piecesCommerciales.numero, avoir));
    await certifierPiece(org, user, a.id, ENVOI, appel);
    expect(String(appel.mock.calls[1][0])).toMatch(/\/external\/invoices\/f\d+\/refund$/);
    expect(JSON.parse(String(appel.mock.calls[1][1]?.body)).items).toEqual([{ id: expect.stringMatching(/^a\d+$/), quantity: 1 }]);
    await expect(db.transaction((tx) => annulerAvoirDans(tx, org, a.id, "Erreur", admin()))).rejects.toThrow(/DGI/);
  });

  it("un refus se renvoie ; un silence attend une vérification", async () => {
    const id = await facture();
    const refuse = vi.fn<typeof fetch>(async () => Response.json({ message: "NCC inconnu" }, { status: 400 }));
    expect(await certifierPiece(org, user, id, ENVOI, refuse)).toMatchObject({ statut: "echec", erreur: "Refusée par la DGI : NCC inconnu" });
    const injoignable = vi.fn<typeof fetch>(async () => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })));
    expect((await certifierPiece(org, user, id, ENVOI, injoignable)).statut).toBe("echec");
    const muet = vi.fn<typeof fetch>(async () => Promise.reject(new DOMException("délai", "TimeoutError")));
    expect((await certifierPiece(org, user, id, ENVOI, muet)).statut).toBe("incertaine");

    const appel = accepte();
    await expect(certifierPiece(org, user, id, ENVOI, appel)).rejects.toThrow(/à vérifier/);
    expect(appel).not.toHaveBeenCalled();
    await leverDoute(org, user, id, null);
    expect((await certifierPiece(org, user, id, ENVOI, appel)).statut).toBe("certifiee");
    await expect(leverDoute(org, user, id, null)).rejects.toThrow(/pas à vérifier/);
  });

  it("un envoi coupé en route se présente comme à vérifier, et l'essai ne bloque pas la production", async () => {
    const id = await facture();
    await db.insert(certificationsFne).values({ organizationId: org, pieceId: id, environnement: "production", statut: "en_cours", envoyeeLe: new Date(Date.now() - 600_000) });
    expect((await situationFne(org))?.certifications[id].statut).toBe("incertaine");
    await leverDoute(org, user, id, { reference: "REF-MAIN", jeton: "https://exemple/main" });
    expect((await certificationImprimee(org, id))?.reference).toBe("REF-MAIN");

    await enregistrerReglagesFne(org, user, { ...REGLAGES, environnement: "test", cleTest: "cle-essai" });
    const essai = await facture();
    await certifierPiece(org, user, essai, ENVOI, accepte());
    await db.transaction((tx) => supprimerFactureClientDans(tx, org, essai, admin()));
  });
});
