import { describe, expect, it } from "vitest";

import { bilanDe, formatNote, issueDe, libellePeriode, lireNote, mentionDe, noteFinale, periodeDe, type TacheEvaluee } from "@/modules/taches/evaluations-regles";

const tache = (p: Partial<TacheEvaluee>): TacheEvaluee => ({
  id: "t",
  numero: "TCH-2026-00001",
  titre: "Tâche",
  priorite: "normale",
  statut: "a_faire",
  echeance: "2026-12-10",
  termineeLe: null,
  ...p,
});

describe("issue d'une tâche", () => {
  it("terminée avant ou à l'échéance : à temps", () => {
    expect(issueDe(tache({ statut: "terminee", termineeLe: "2026-12-10" }), "2026-12-18", "2026-12-31")).toBe("a_temps");
  });
  it("terminée après l'échéance : en retard", () => {
    expect(issueDe(tache({ statut: "terminee", termineeLe: "2026-12-11" }), "2026-12-18", "2026-12-31")).toBe("en_retard");
  });
  it("non terminée, échéance passée : non terminée", () => {
    expect(issueDe(tache({ statut: "en_cours" }), "2026-12-18", "2026-12-31")).toBe("non_terminee");
  });
  it("non terminée, échéance à venir : ne compte pas encore", () => {
    expect(issueDe(tache({ echeance: "2026-12-20" }), "2026-12-18", "2026-12-31")).toBe("pas_encore_due");
    expect(issueDe(tache({ echeance: "2026-12-18" }), "2026-12-18", "2026-12-31")).toBe("pas_encore_due");
  });
  it("sans échéance : jugée à la fin de la période", () => {
    expect(issueDe(tache({ echeance: null }), "2026-12-18", "2026-12-31")).toBe("pas_encore_due");
    expect(issueDe(tache({ echeance: null }), "2027-01-02", "2026-12-31")).toBe("non_terminee");
  });
});

describe("bilan pondéré par la priorité", () => {
  const aujourdhui = "2026-12-31";
  it("tout terminé à temps : 100 % et 20 / 20", () => {
    const b = bilanDe([tache({ statut: "terminee", termineeLe: "2026-12-01" }), tache({ priorite: "urgente", statut: "terminee", termineeLe: "2026-12-09" })], aujourdhui, aujourdhui);
    expect(b).toMatchObject({ comptees: 2, terminees: 2, aTemps: 2, tauxRealisation: 100, tauxPonctualite: 100, noteTaches: 200 });
  });

  it("une urgente manquée pèse plus qu'une basse réussie", () => {
    // basse (1) à temps, urgente (4) non faite : 1/5 du poids terminé
    const b = bilanDe([tache({ priorite: "basse", statut: "terminee", termineeLe: "2026-12-01" }), tache({ priorite: "urgente" })], aujourdhui, aujourdhui);
    expect(b.tauxRealisation).toBe(20);
    expect(b.noteTaches).toBe(40); // 4 / 20
  });

  it("le retard coûte un quart de la tâche", () => {
    const b = bilanDe([tache({ statut: "terminee", termineeLe: "2026-12-15" })], aujourdhui, aujourdhui);
    expect(b).toMatchObject({ tauxRealisation: 100, tauxPonctualite: 0, enRetard: 1, noteTaches: 150 });
  });

  it("mélange : arrondi au dixième le plus proche, sans flottant stocké", () => {
    // normale à temps (2×100), haute en retard (3×75), basse ratée (1×0) : 425 / 600 × 200 = 141,67
    const b = bilanDe(
      [
        tache({ statut: "terminee", termineeLe: "2026-12-05" }),
        tache({ priorite: "haute", statut: "terminee", termineeLe: "2026-12-20" }),
        tache({ priorite: "basse" }),
      ],
      aujourdhui,
      aujourdhui,
    );
    expect(b.tauxRealisation).toBe(83); // 5 / 6
    expect(b.tauxPonctualite).toBe(50);
    expect(b.noteTaches).toBe(142);
    expect(Number.isInteger(b.noteTaches)).toBe(true);
  });

  it("les tâches pas encore échues ne comptent pas", () => {
    const b = bilanDe([tache({ echeance: "2027-01-10" })], "2026-12-18", "2026-12-31");
    expect(b).toMatchObject({ comptees: 0, pasEncoreDues: 1, tauxRealisation: 0, tauxPonctualite: null, noteTaches: null });
  });
});

describe("note finale et mention", () => {
  it("70 % tâches, 30 % appréciation", () => {
    expect(noteFinale(150, 180)).toBe(159);
  });
  it("une seule des deux : celle-là", () => {
    expect(noteFinale(150, null)).toBe(150);
    expect(noteFinale(null, 120)).toBe(120);
    expect(noteFinale(null, null)).toBeNull();
  });
  it("mentions", () => {
    expect(mentionDe(200)).toBe("excellent");
    expect(mentionDe(160)).toBe("excellent");
    expect(mentionDe(159)).toBe("tres_bien");
    expect(mentionDe(120)).toBe("bien");
    expect(mentionDe(100)).toBe("passable");
    expect(mentionDe(99)).toBe("insuffisant");
  });
});

describe("saisie et affichage d'une note", () => {
  it("lit 14, 14,5 et 14.5 en dixièmes", () => {
    expect(lireNote("14")).toBe(140);
    expect(lireNote("14,5")).toBe(145);
    expect(lireNote(" 14.5 ")).toBe(145);
    expect(lireNote("20")).toBe(200);
    expect(lireNote("")).toBeNull();
  });
  it("refuse hors de 0-20 et l'illisible", () => {
    expect(lireNote("20,5")).toBeUndefined();
    expect(lireNote("-1")).toBeUndefined();
    expect(lireNote("14,25")).toBeUndefined();
    expect(lireNote("abc")).toBeUndefined();
  });
  it("affiche à la française", () => {
    expect(formatNote(145)).toBe("14,5");
    expect(formatNote(140)).toBe("14");
    expect(formatNote(5)).toBe("0,5");
    expect(formatNote(null)).toBe("–");
  });
});

describe("périodes", () => {
  it("mois, trimestre, semestre, année civils", () => {
    expect(periodeDe("mois", "2026-02-14")).toEqual({ debut: "2026-02-01", fin: "2026-02-28" });
    expect(periodeDe("mois", "2028-02-14")).toEqual({ debut: "2028-02-01", fin: "2028-02-29" });
    expect(periodeDe("trimestre", "2026-12-18")).toEqual({ debut: "2026-10-01", fin: "2026-12-31" });
    expect(periodeDe("semestre", "2026-05-02")).toEqual({ debut: "2026-01-01", fin: "2026-06-30" });
    expect(periodeDe("annee", "2026-05-02")).toEqual({ debut: "2026-01-01", fin: "2026-12-31" });
  });
  it("libellés", () => {
    expect(libellePeriode("2026-12-01", "2026-12-31")).toBe("décembre 2026");
    expect(libellePeriode("2026-10-01", "2026-12-31")).toBe("4e trimestre 2026");
    expect(libellePeriode("2026-01-01", "2026-03-31")).toBe("1er trimestre 2026");
    expect(libellePeriode("2026-07-01", "2026-12-31")).toBe("2e semestre 2026");
    expect(libellePeriode("2026-01-01", "2026-12-31")).toBe("année 2026");
    expect(libellePeriode("2026-11-03", "2026-12-15")).toBe("du 03/11/2026 au 15/12/2026");
  });
});
