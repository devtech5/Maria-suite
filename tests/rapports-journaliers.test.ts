import { describe, expect, it } from "vitest";

import {
  formatDuree,
  heureDuRappel,
  heureDuRecapSemaine,
  heuresArrondies,
  joursOuvres,
  lignesDeStatut,
  lireLignes,
  manquants,
  moisDe,
  peutExaminer,
  pourcent,
  recapParMois,
  recapParService,
  refusJour,
  semaineDe,
  semestreDe,
  soumisEnRetard,
  type RapportResume,
} from "@/modules/taches/rapports-regles";

const ID = "0190a3b4-0000-7000-8000-000000000001";

describe("lecture des lignes", () => {
  it("garde les lignes touchées, ignore les tâches proposées restées vides, force 100 % sur une terminée", () => {
    const r = lireLignes([
      { tacheId: ID, numero: "TCH-1", libelle: "Plans", statut: "en_cours", avancement: "70", minutes: 210, commentaire: " Coupes " },
      { tacheId: "0190a3b4-0000-7000-8000-000000000002", libelle: "Pas touchée", statut: "en_cours", minutes: 0, commentaire: "" },
      { tacheId: null, libelle: "Réunion", statut: "terminee", avancement: 20, minutes: 60, commentaire: "" },
    ]);
    expect(r).toEqual({
      ok: true,
      lignes: [
        { tacheId: ID, numero: "TCH-1", libelle: "Plans", statut: "en_cours", avancement: 70, minutes: 210, commentaire: "Coupes" },
        { tacheId: null, numero: null, libelle: "Réunion", statut: "terminee", avancement: 100, minutes: 60, commentaire: "" },
      ],
    });
  });

  it("refuse ce qui ne va pas, en le disant", () => {
    expect(lireLignes("x")).toMatchObject({ ok: false });
    expect(lireLignes([{ libelle: "A", statut: "terminee", minutes: 30 }])).toMatchObject({ ok: false, message: /libellé/ });
    expect(lireLignes([{ libelle: "Réunion", statut: "fini", minutes: 30 }])).toMatchObject({ ok: false, message: /Statut/ });
    expect(lireLignes([{ libelle: "Réunion", statut: "en_cours", minutes: 30, avancement: 120 }])).toMatchObject({ ok: false, message: /0 à 100/ });
    expect(lireLignes([{ libelle: "Réunion", statut: "en_cours", minutes: 2.5 }])).toMatchObject({ ok: false, message: /Temps/ });
    expect(lireLignes([{ libelle: "A1", statut: "en_cours", minutes: 1000 }, { libelle: "A2", statut: "en_cours", minutes: 500 }])).toMatchObject({ ok: false, message: /24 heures/ });
    expect(
      lireLignes([
        { tacheId: ID, libelle: "A1", statut: "en_cours", minutes: 10 },
        { tacheId: ID, libelle: "A1", statut: "en_cours", minutes: 10 },
      ]),
    ).toMatchObject({ ok: false, message: /deux fois/ });
  });
});

describe("durées et pourcentages", () => {
  it("écrit les durées comme on les lit", () => {
    expect(formatDuree(465)).toBe("7 h 45");
    expect(formatDuree(60)).toBe("1 h");
    expect(formatDuree(30)).toBe("30 min");
    expect(formatDuree(0)).toBe("0 min");
    expect(heuresArrondies(89)).toBe(1);
    expect(heuresArrondies(90)).toBe(2);
  });
  it("arrondit le pourcentage à l'entier le plus proche, sans flottant", () => {
    expect(pourcent(196, 228)).toBe(86);
    expect(pourcent(1, 3)).toBe(33);
    expect(pourcent(2, 3)).toBe(67);
    expect(pourcent(1, 0)).toBe(0);
  });
});

describe("jours et périodes", () => {
  it("ne se rédige ni à l'avance, ni au-delà de 7 jours", () => {
    expect(refusJour("2026-12-17", "2026-12-17")).toBeNull();
    expect(refusJour("2026-12-10", "2026-12-17")).toBeNull();
    expect(refusJour("2026-12-09", "2026-12-17")).toMatch(/7 jours/);
    expect(refusJour("2026-12-18", "2026-12-17")).toMatch(/avance/);
    expect(refusJour("2026-02-30", "2026-12-17")).toMatch(/invalide/);
  });
  it("trouve la semaine de travail, du lundi au samedi, et le semestre", () => {
    expect(semaineDe("2026-12-17")).toMatchObject({ du: "2026-12-14", au: "2026-12-19", libelle: "Semaine 51 · du 14/12/2026 au 19/12/2026" });
    expect(semaineDe("2026-12-20")).toMatchObject({ du: "2026-12-14" });
    expect(semaineDe("2026-12-14")).toMatchObject({ du: "2026-12-14" });
    expect(semestreDe("2026-12-17")).toMatchObject({ du: "2026-07-01", au: "2026-12-31" });
    expect(semestreDe("2026-06-30")).toMatchObject({ du: "2026-01-01", au: "2026-06-30" });
    expect(moisDe("2026-07-01", "2026-12-31")).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });
  it("compte les jours ouvrés écoulés, dimanche exclu", () => {
    expect(joursOuvres("2026-12-14", "2026-12-19", "2026-12-31")).toBe(6);
    expect(joursOuvres("2026-12-14", "2026-12-19", "2026-12-17")).toBe(4);
    expect(joursOuvres("2026-12-14", "2026-12-21", "2026-12-31")).toBe(7);
  });
  it("rappelle à 17 h 30 en semaine, prépare la semaine le vendredi à 18 h", () => {
    expect(heureDuRappel("2026-12-17", 17, 29)).toBe(false);
    expect(heureDuRappel("2026-12-17", 17, 30)).toBe(true);
    expect(heureDuRappel("2026-12-20", 19, 0)).toBe(false);
    expect(heureDuRecapSemaine("2026-12-18", 17)).toBe(false);
    expect(heureDuRecapSemaine("2026-12-18", 18)).toBe(true);
    expect(heureDuRecapSemaine("2026-12-19", 8)).toBe(true);
  });
  it("dit un rapport en retard passé 10 h le lendemain", () => {
    expect(soumisEnRetard("2026-12-16", "2026-12-16", 23)).toBe(false);
    expect(soumisEnRetard("2026-12-16", "2026-12-17", 9)).toBe(false);
    expect(soumisEnRetard("2026-12-16", "2026-12-17", 10)).toBe(true);
    expect(soumisEnRetard("2026-12-16", "2026-12-18", 8)).toBe(true);
  });
});

describe("examen", () => {
  it("revient au supérieur ou à qui suit les rapports, jamais à l'auteur, et seulement soumis", () => {
    const equipe = new Set(["a"]);
    expect(peutExaminer({ userId: "a", statut: "soumis" }, { userId: "chef", suivre: false, subordonnes: equipe })).toBe(true);
    expect(peutExaminer({ userId: "b", statut: "soumis" }, { userId: "chef", suivre: false, subordonnes: equipe })).toBe(false);
    expect(peutExaminer({ userId: "b", statut: "soumis" }, { userId: "dg", suivre: true, subordonnes: new Set() })).toBe(true);
    expect(peutExaminer({ userId: "dg", statut: "soumis" }, { userId: "dg", suivre: true, subordonnes: new Set() })).toBe(false);
    expect(peutExaminer({ userId: "a", statut: "valide" }, { userId: "chef", suivre: true, subordonnes: equipe })).toBe(false);
  });
});

describe("récap", () => {
  const l = (statut: "en_cours" | "terminee" | "bloquee", minutes: number, tacheId: string | null = null, libelle = "x") => ({ tacheId, numero: tacheId ? "TCH" : null, libelle, statut, avancement: null, minutes, commentaire: "" });
  const rapports: RapportResume[] = [
    { id: "1", userId: "a", nom: "Aya", service: "Études", jour: "2026-12-14", statut: "valide", lignes: [l("terminee", 120), l("bloquee", 60, ID)] },
    { id: "2", userId: "a", nom: "Aya", service: "Études", jour: "2026-12-15", statut: "soumis", lignes: [l("bloquee", 30, ID)] },
    { id: "3", userId: "b", nom: "Brice", service: null, jour: "2026-12-15", statut: "soumis", lignes: [l("terminee", 480)] },
    { id: "4", userId: "c", nom: "Awa", service: "Études", jour: "2026-12-15", statut: "brouillon", lignes: [l("terminee", 60)] },
  ];
  const attendus = [
    { userId: "a", nom: "Aya", service: "Études" },
    { userId: "b", nom: "Brice", service: null },
    { userId: "c", nom: "Awa", service: "Études" },
  ];

  it("compte par service, sans les brouillons, « Sans service » en dernier", () => {
    const { services, total } = recapParService(rapports, attendus, 2);
    expect(services).toEqual([
      { service: "Études", attendus: 4, rendus: 2, valides: 1, terminees: 1, bloquees: 2, minutes: 210 },
      { service: "Sans service", attendus: 2, rendus: 1, valides: 0, terminees: 1, bloquees: 0, minutes: 480 },
    ]);
    expect(total).toEqual({ service: "Total", attendus: 6, rendus: 3, valides: 1, terminees: 2, bloquees: 2, minutes: 690 });
  });
  it("liste les manquants du jour et une tâche bloquée une seule fois, à son dernier jour", () => {
    expect(manquants(attendus, rapports, "2026-12-15").map((a) => a.nom)).toEqual(["Awa"]);
    expect(lignesDeStatut(rapports, "bloquee")).toEqual([{ jour: "2026-12-15", nom: "Aya", service: "Études", numero: "TCH", libelle: "x", commentaire: "" }]);
  });
  it("fait le récap mois par mois", () => {
    expect(recapParMois(rapports, ["2026-11", "2026-12"])).toEqual([
      { mois: "2026-11", rendus: 0, terminees: 0, minutes: 0 },
      { mois: "2026-12", rendus: 3, terminees: 2, minutes: 690 },
    ]);
  });
});
