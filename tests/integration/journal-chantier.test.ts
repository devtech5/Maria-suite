import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerIntervenantPour } from "@/modules/personnes/creation";
import { listerIntervenants } from "@/modules/personnes/requetes";
import { newId } from "@/lib/ids";
import {
  annulerPresencePour,
  bilanDuProjet,
  deciderJournalPour,
  enregistrerJournalPour,
  fichePreparee,
  journauxDuProjet,
  pageDuJour,
  pointerArriveePour,
  pointerDepartPour,
  presencesDuJour,
  verserPourChantier,
  type SaisieJournal,
} from "@/modules/projets/journal";
import { FICHE_VIDE, type FicheJournal } from "@/modules/projets/journal-fiche";
import { projets } from "@/modules/projets/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let projet: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  projet = newId();
  await db.insert(projets).values({ id: projet, organizationId: org, code: "PRJ-001", nom: "Villa Cocody", statut: "en_cours" });
});
afterAll(async () => fermer());

const saisie = (s: Partial<SaisieJournal> = {}): SaisieJournal => ({
  meteo: "ensoleille",
  arretIntemperies: false,
  effectifOuvriers: 6,
  effectifEncadrement: 1,
  effectifSousTraitants: 0,
  travauxRealises: null,
  avancement: 12,
  epiConformes: true,
  securite: null,
  materiels: [{ sens: "livre", designation: "Ciment CPJ 45", quantite: 40_000, unite: "sacs", reference: "BL-1" }],
  incidents: null,
  decisions: null,
  observations: null,
  ...s,
});

describe("journal de chantier", () => {
  it("s'enregistre, se soumet, se renvoie, se valide, puis ne bouge plus", async () => {
    const jour = "2026-03-02";
    await enregistrerJournalPour(org, user, projet, jour, saisie(), false, []);
    expect((await pageDuJour(org, projet, jour))?.statut).toBe("brouillon");
    await expect(enregistrerJournalPour(org, user, projet, jour, saisie(), true, [])).rejects.toThrow(/travaux réalisés/);
    await enregistrerJournalPour(org, user, projet, jour, saisie({ travauxRealises: "Coulage dalle R+1" }), true, []);
    const page = (await pageDuJour(org, projet, jour))!;
    expect(page).toMatchObject({ statut: "soumis", travauxRealises: "Coulage dalle R+1", materiels: [{ quantite: 40_000 }] });

    await expect(deciderJournalPour(org, user, projet, page.id, "a_reprendre", "")).rejects.toThrow(/reprendre/);
    await deciderJournalPour(org, user, projet, page.id, "a_reprendre", "Effectif encadrement manquant");
    expect((await pageDuJour(org, projet, jour))?.statut).toBe("a_reprendre");
    await enregistrerJournalPour(org, user, projet, jour, saisie({ travauxRealises: "Coulage dalle R+1", effectifEncadrement: 2 }), true, []);
    await deciderJournalPour(org, user, projet, page.id, "valide", "");
    expect((await pageDuJour(org, projet, jour))).toMatchObject({ statut: "valide", effectifEncadrement: 2 });
    await expect(enregistrerJournalPour(org, user, projet, jour, saisie(), false, [])).rejects.toThrow(/validée/);
  });

  it("refuse un jour à venir", async () => {
    await expect(enregistrerJournalPour(org, user, projet, "2999-01-01", saisie(), false, [])).rejects.toThrow(/à venir/);
  });
});

describe("fiche de suivi des travaux", () => {
  const fiche = (executee: number): FicheJournal => ({
    ...FICHE_VIDE,
    site: "Lot 12",
    bailleur: "BOAD",
    personnel: [{ fonction: "Maçon", hommes: 4, femmes: 1, observation: null }],
    travaux: [{ designation: "Béton de fondation", unite: "m³", prevue: 40_000, executee }],
  });

  it("vit à côté du journal, cumule les travaux d'un jour à l'autre, et se fige à la validation", async () => {
    const chantier = newId();
    await db.insert(projets).values({ id: chantier, organizationId: org, code: "PRJ-002", nom: "Immeuble Bingerville", statut: "en_cours" });
    const suivi = (jour: string, executee: number, soumettre = false) => enregistrerJournalPour(org, user, chantier, jour, saisie({ fiche: fiche(executee) }), soumettre, [], "suivi");
    await suivi("2026-04-01", 10_000);
    await suivi("2026-04-02", 5_500, true);
    await expect(enregistrerJournalPour(org, user, chantier, "2026-04-03", saisie(), true, [], "suivi")).rejects.toThrow(/travaux exécutés/);

    // Le journal du même jour est une autre page, avec son propre statut.
    expect(await pageDuJour(org, chantier, "2026-04-02")).toBeNull();
    await enregistrerJournalPour(org, user, chantier, "2026-04-02", saisie({ travauxRealises: "Semelles", fiche: { ...FICHE_VIDE, moyensHumains: "Deux équipes" } }), false, []);
    // Réécrit hors ligne, sans fiche : ses rubriques restent.
    await enregistrerJournalPour(org, user, chantier, "2026-04-02", saisie({ travauxRealises: "Semelles nord" }), false, []);
    expect(await pageDuJour(org, chantier, "2026-04-02")).toMatchObject({ statut: "brouillon", travauxRealises: "Semelles nord", fiche: { moyensHumains: "Deux équipes" } });

    const lendemain = (await pageDuJour(org, chantier, "2026-04-02", "suivi"))!;
    expect(lendemain).toMatchObject({ statut: "soumis", fiche: { travaux: [{ cumul: 15_500 }] } });
    expect((await journauxDuProjet(org, chantier, 60, "suivi")).map((p) => p.effectif)).toEqual([5, 5]);
    expect(await journauxDuProjet(org, chantier)).toHaveLength(1);

    await deciderJournalPour(org, user, chantier, lendemain.id, "valide", "");
    await suivi("2026-04-01", 20_000);
    expect((await pageDuJour(org, chantier, "2026-04-02", "suivi"))?.fiche?.travaux[0].cumul).toBe(15_500);

    const preparee = await fichePreparee(org, chantier, "2026-04-03", "MARIA GROUP", "suivi");
    expect(preparee).toMatchObject({ site: "Lot 12", bailleur: "BOAD", personnel: [{ fonction: "Maçon", hommes: 0 }], travaux: [{ prevue: 40_000, executee: 0 }] });
  });
});

describe("pointage du chantier", () => {
  it("valorise le départ d'un journalier, annule par pointage inverse, et fait le bilan avec avances", async () => {
    const jour = "2026-03-03";
    const { id: macon } = await creerIntervenantPour(org, { nom: "Koffi Maçon", qualification: "Maçon", taux: 8_000 }, user);
    const { id: carreleur } = await creerIntervenantPour(org, { nom: "Yao Carreleur", qualification: "Carreleur", mode: "unite", taux: 1_500, uniteLibelle: "m²" }, user);

    await pointerArriveePour(org, user, projet, macon, jour, "07:30");
    await expect(pointerArriveePour(org, user, projet, macon, jour, "08:00")).rejects.toThrow(/déjà pointé/);
    await pointerArriveePour(org, user, projet, carreleur, jour, "08:00");
    let presences = await presencesDuJour(org, projet, jour);
    expect(presences.map((p) => p.nom)).toEqual(["Koffi Maçon", "Yao Carreleur"]);

    const pm = presences.find((p) => p.workerId === macon)!;
    await expect(pointerDepartPour(org, user, projet, pm.id, "06:00", 1000)).rejects.toThrow(/précède/);
    expect(await pointerDepartPour(org, user, projet, pm.id, "16:30", 1000)).toEqual({ montant: 8_000 });
    await expect(pointerDepartPour(org, user, projet, pm.id, "17:00", 1000)).rejects.toThrow(/déjà pointé/);
    // À l'unité : la présence ne valorise rien.
    const pc = presences.find((p) => p.workerId === carreleur)!;
    expect(await pointerDepartPour(org, user, projet, pc.id, "12:00", 500)).toEqual({ montant: null });

    // Demi-journée le lendemain.
    await pointerArriveePour(org, user, projet, macon, "2026-03-04", "07:30");
    const p2 = (await presencesDuJour(org, projet, "2026-03-04"))[0];
    expect(await pointerDepartPour(org, user, projet, p2.id, "11:30", 500)).toEqual({ montant: 4_000 });

    let bilan = await bilanDuProjet(org, projet);
    expect(bilan.lignes.find((l) => l.workerId === macon)).toMatchObject({ du: 12_000, journees: 1_500, verse: 0, avances: 0, resteDu: 12_000 });
    // Le carreleur figure au bilan : on peut lui verser une avance.
    expect(bilan.lignes.find((l) => l.workerId === carreleur)).toMatchObject({ du: 0, resteDu: 0 });

    await verserPourChantier(org, user, projet, { workerId: macon, montant: 5_000, moyen: "especes", reference: null, avance: false });
    await verserPourChantier(org, user, projet, { workerId: carreleur, montant: 10_000, moyen: "mobile_money", reference: "MM-1", avance: true });
    bilan = await bilanDuProjet(org, projet);
    expect(bilan.lignes.find((l) => l.workerId === macon)).toMatchObject({ du: 12_000, verse: 5_000, resteDu: 7_000 });
    expect(bilan.lignes.find((l) => l.workerId === carreleur)).toMatchObject({ avances: 10_000, resteDu: -10_000 });
    expect(bilan.total).toEqual({ du: 12_000, verse: 5_000, avances: 10_000, resteDu: -3_000 });

    // Annuler la demi-journée : pointage inverse, le dû global de l'intervenant suit.
    await expect(annulerPresencePour(org, user, projet, p2.id, "")).rejects.toThrow(/motif/);
    await annulerPresencePour(org, user, projet, p2.id, "Absent en réalité");
    bilan = await bilanDuProjet(org, projet);
    expect(bilan.lignes.find((l) => l.workerId === macon)).toMatchObject({ du: 8_000, journees: 1_000, resteDu: 3_000 });
    expect((await listerIntervenants(org, true)).find((i) => i.id === macon)?.du).toBe(3_000);
    presences = await presencesDuJour(org, projet, "2026-03-04");
    expect(presences).toHaveLength(0);
  });
});

describe("pointage saisi hors ligne", () => {
  it("garde l'identifiant de présence produit par l'appareil : le départ s'y rattache", async () => {
    const jour = "2026-03-10";
    const { id: ferrailleur } = await creerIntervenantPour(org, { nom: "Bamba Ferrailleur", qualification: "Ferrailleur", taux: 7_000 }, user);
    const presenceId = newId();
    await pointerArriveePour(org, user, projet, ferrailleur, jour, "07:15", presenceId);
    expect((await presencesDuJour(org, projet, jour)).map((p) => p.id)).toEqual([presenceId]);
    expect(await pointerDepartPour(org, user, projet, presenceId, "16:00", 1000)).toEqual({ montant: 7_000 });
    // Un renvoi de la même arrivée ne crée pas de seconde présence.
    await expect(pointerArriveePour(org, user, projet, ferrailleur, jour, "07:15", presenceId)).rejects.toThrow(/déjà pointé/);
  });
});

