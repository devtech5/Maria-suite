import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { affaires, echangesClients, notifications, piecesCommerciales, tiers } from "@/db/schema";
import { newId } from "@/lib/ids";
import { enregistrerCommercialDans } from "@/modules/commerciaux/creation";
import { rappelerPour } from "@/modules/crm/rappels";
import {
  annulerSuiviPour,
  changerEtapePour,
  creerAffairePour,
  devisRattachables,
  etiquettesUtilisees,
  listerAffaires,
  modifierAffairePour,
  noterEchangePour,
  planifierSuiviPour,
  poserEtiquettesPour,
  prospectsOuverts,
  realiserSuiviPour,
  statutsProspects,
  suiviClients,
  suivisAFaire,
} from "@/modules/crm/requetes";
import { listerPieces } from "@/modules/facturation/requetes";
import { ajouterProspectPour, convertirProspectPour, creerPlanPour } from "@/modules/prospection/requetes";
import { creerTiersPour } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

// `after` de Next n'existe pas hors d'une requête : les rappels sont appelés directement.
vi.mock("next/server", () => ({ after: (f: () => unknown) => f() }));

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let commercial: string;
let client: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: commercial } = await db.transaction((tx) =>
    enregistrerCommercialDans(tx, org, null, { nom: "Awa Koné", base: "ca_ht", tauxBp: 0, fixeMensuel: 0, objectifMensuel: 0 }, user),
  ));
  ({ id: client } = await creerTiersPour(org, { nom: "SOCOCE", nature: "entreprise", estClient: true }, user));
});
afterAll(async () => fermer());

describe("relation client sur une vraie base", () => {
  it("étiquettes normalisées et dédoublonnées", async () => {
    expect(await poserEtiquettesPour(org, user, client, "VIP, vip ; Plateau")).toEqual(["VIP", "Plateau"]);
    const [t] = await db.select({ e: tiers.etiquettes }).from(tiers).where(eq(tiers.id, client));
    expect(t.e).toEqual(["VIP", "Plateau"]);
    expect(await etiquettesUtilisees(org)).toEqual(["Plateau", "VIP"]);
  });

  it("échange noté, suivi planifié puis fait : dernier contact et prochain suivi", async () => {
    await expect(noterEchangePour(org, user, client, { dateEchange: "2026-12-10", canal: "appel", objet: "Point livraison", compteRendu: "" }, "2026-12-14")).rejects.toThrow(/compte rendu/);
    await expect(noterEchangePour(org, user, client, { dateEchange: "2026-12-20", canal: "appel", objet: "x", compteRendu: "y" }, "2026-12-14")).rejects.toThrow(/demain/);
    await noterEchangePour(org, user, client, { dateEchange: "2026-12-10", canal: "appel", objet: "Point livraison", compteRendu: "Livraison confirmée." }, "2026-12-14");
    const { id: suivi } = await planifierSuiviPour(org, user, client, { dateEchange: "2026-12-12", canal: "visite", objet: "Présenter la gamme 2027" });

    const aFaire = await suivisAFaire(org, "2026-12-14");
    expect(aFaire.map((x) => [x.client, x.objet, x.responsableUserId, x.responsable])).toEqual([["SOCOCE", "Présenter la gamme 2027", user, "Exploitant"]]);
    let s = (await suiviClients(org)).get(client);
    expect(s?.dernierContact).toBe("2026-12-10");
    expect(s?.prochainSuivi).toBe("2026-12-12");
    expect(s?.echanges[0].statut).toBe("prevue");

    // Le rappel du suivi en retard part une seule fois.
    const poses = await rappelerPour(org);
    expect(poses).toBeGreaterThanOrEqual(1);
    expect(await rappelerPour(org)).toBe(0);
    const cloche = await db.select().from(notifications).where(eq(notifications.organizationId, org));
    expect(cloche.some((n) => n.categorie === "crm" && n.titre.includes("SOCOCE"))).toBe(true);

    await realiserSuiviPour(org, user, suivi, "Gamme présentée, commande attendue.", "2026-12-14", { dateEchange: "2026-12-20", canal: "appel", objet: "Prendre la commande" });
    s = (await suiviClients(org)).get(client);
    expect(s?.dernierContact).toBe("2026-12-12");
    expect(s?.prochainSuivi).toBe("2026-12-20");
    const prevu = s?.echanges.find((e) => e.statut === "prevue");
    await annulerSuiviPour(org, user, prevu!.id);
    await expect(annulerSuiviPour(org, user, prevu!.id)).rejects.toThrow(/plus à faire/);
    expect((await suiviClients(org)).get(client)?.prochainSuivi).toBeNull();
  });

  it("affaire : numéro, étapes, motif de perte, gagnée close", async () => {
    const { id, numero } = await creerAffairePour(org, user, { titre: "Équipement du siège", tiersId: client, commercialId: commercial, montant: 2_000_000, etape: "proposition", dateCloturePrevue: "2027-01-15" }, "2026-12-14");
    expect(numero).toBe("AFF-2026-00001");
    let [a] = await listerAffaires(org);
    expect(a.probabilite).toBe(50);
    expect(a.client).toBe("SOCOCE");
    expect(a.commercial).toBe("Awa Koné");

    await changerEtapePour(org, user, id, "negociation");
    await expect(changerEtapePour(org, user, id, "perdue")).rejects.toThrow(/pourquoi/);
    await changerEtapePour(org, user, id, "perdue", "Concurrent moins cher");
    await expect(modifierAffairePour(org, user, id, { titre: "x", tiersId: client, montant: 1 })).rejects.toThrow(/close/);
    await changerEtapePour(org, user, id, "negociation");
    await changerEtapePour(org, user, id, "gagnee");
    [a] = await listerAffaires(org);
    expect(a.etape).toBe("gagnee");
    expect(a.probabilite).toBe(100);
    expect(a.closeLe).not.toBeNull();
    await expect(changerEtapePour(org, user, id, "perdue", "x")).rejects.toThrow(/close/);
  });

  it("une affaire sur un prospect passe sur la fiche client à la conversion", async () => {
    const { id: planId } = await creerPlanPour(org, user, { commercialId: commercial, titre: "Mutuelles", debut: "2026-12-01", fin: "2026-12-31" });
    const { id: prospectId } = await ajouterProspectPour(org, user, planId, { nom: "Mutuelle des enseignants", nature: "mutuelle" });
    expect((await prospectsOuverts(org)).map((p) => [p.nom, p.commercialId])).toEqual([["Mutuelle des enseignants", commercial]]);
    const { id } = await creerAffairePour(org, user, { titre: "Offre de groupe", prospectId, montant: 1_500_000 }, "2026-12-14");
    await expect(changerEtapePour(org, user, id, "gagnee")).rejects.toThrow(/pas encore client/);
    const { tiersId } = await convertirProspectPour(org, user, prospectId);
    const [a] = await db.select().from(affaires).where(eq(affaires.id, id));
    expect(a.tiersId).toBe(tiersId);
    await changerEtapePour(org, user, id, "gagnee");
    expect((await statutsProspects(org)).map((x) => [x.statut, x.commercial])).toEqual([["converti", "Awa Koné"]]);
  });

  it("un devis envoyé il y a plus de 5 jours ouvrés est à relancer et rappelé à son auteur", async () => {
    const id = newId();
    await db.insert(piecesCommerciales).values({
      id,
      organizationId: org,
      nature: "devis",
      numero: "DEV-2026-00001",
      statut: "emise",
      clientId: client,
      clientNom: "SOCOCE",
      datePiece: "2020-01-01",
      totalTtc: 118_000,
      userId: user,
    });
    const [p] = (await listerPieces(org)).filter((x) => x.id === id);
    expect(p.aRelancer).toBe(true);
    expect((await devisRattachables(org)).map((d) => d.numero)).toEqual(["DEV-2026-00001"]);
    expect(await rappelerPour(org)).toBe(1);
    expect(await rappelerPour(org)).toBe(0);
    await db.update(piecesCommerciales).set({ derniereRelanceLe: new Date() }).where(eq(piecesCommerciales.id, id));
    expect((await listerPieces(org)).find((x) => x.id === id)?.aRelancer).toBe(false);
  });

  it("un échange ne se rattache qu'à une affaire du même client", async () => {
    const { id: autre } = await creerTiersPour(org, { nom: "Autre client", nature: "entreprise", estClient: true }, user);
    const { id } = await creerAffairePour(org, user, { titre: "Contrat d'entretien", tiersId: autre, montant: 500_000 }, "2026-12-14");
    await expect(noterEchangePour(org, user, client, { dateEchange: "2026-12-14", canal: "appel", objet: "x", compteRendu: "y", affaireId: id }, "2026-12-14")).rejects.toThrow(/pas celle/);
    const lignes = await db.select().from(echangesClients).where(eq(echangesClients.tiersId, autre));
    expect(lignes).toHaveLength(0);
  });
});
