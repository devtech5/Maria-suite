import { describe, expect, it } from "vitest";

import {
  calculerSolde,
  chevauche,
  etatDuJour,
  horaireDu,
  minutesJournee,
  minutesTravaillees,
  refusHoraire,
  type Horaire,
  feriesProposes,
  formatJours,
  gestesConge,
  heureLocale,
  instantLocal,
  jourLocal,
  jourSemaine,
  joursDecomptes,
  moisComplets,
  paques,
  refusCorrectionPointage,
  regleConges,
  retardMinutes,
  type ContexteJour,
} from "@/modules/presences/calcul";
import { plagesParDefaut } from "@/modules/planning/commun-regles";

const SANS_FERIE = { decompte: "ouvrables" as const, joursTravailles: [1, 2, 3, 4, 5], feries: new Set<string>() };

describe("fuseau horaire", () => {
  it("rend le jour et l'heure dans le fuseau de l'entreprise", () => {
    const instant = new Date("2026-10-06T23:30:00Z");
    expect(jourLocal(instant, "Africa/Abidjan")).toBe("2026-10-06");
    expect(jourLocal(instant, "Africa/Lagos")).toBe("2026-10-07");
    expect(heureLocale(instant, "Africa/Abidjan")).toBe("23:30");
  });

  it("convertit une heure locale en instant, aller-retour", () => {
    expect(instantLocal("2026-10-06", "08:15", "Africa/Abidjan").toISOString()).toBe("2026-10-06T08:15:00.000Z");
    const lagos = instantLocal("2026-10-06", "08:15", "Africa/Lagos");
    expect(lagos.toISOString()).toBe("2026-10-06T07:15:00.000Z");
    expect(heureLocale(lagos, "Africa/Lagos")).toBe("08:15");
  });
});

describe("retards", () => {
  it("compte le retard au-delà de la tolérance seulement", () => {
    expect(retardMinutes("08:10", "08:00", 15)).toBe(0);
    expect(retardMinutes("08:15", "08:00", 15)).toBe(0);
    expect(retardMinutes("08:16", "08:00", 15)).toBe(16);
    expect(retardMinutes("07:40", "08:00", 0)).toBe(0);
  });
});

describe("jours fériés", () => {
  it("calcule Pâques", () => {
    expect(paques(2024)).toBe("2024-03-31");
    expect(paques(2025)).toBe("2025-04-20");
    expect(paques(2026)).toBe("2026-04-05");
  });

  it("propose les fériés ivoiriens connus d'avance, sans les fêtes lunaires", () => {
    const f = feriesProposes("CI", 2026);
    const jours = Object.fromEntries(f.map((x) => [x.jour, x.libelle]));
    expect(jours["2026-08-07"]).toBe("Fête de l'indépendance");
    expect(jours["2026-11-15"]).toBe("Journée nationale de la paix");
    expect(jours["2026-04-06"]).toBe("Lundi de Pâques");
    expect(jours["2026-05-14"]).toBe("Ascension");
    expect(jours["2026-05-25"]).toBe("Lundi de Pentecôte");
    expect(f).toHaveLength(10);
    expect(f.some((x) => /Tabaski|Korit/.test(x.libelle))).toBe(false);
  });

  it("ne devine rien pour un pays inconnu", () => {
    expect(feriesProposes("XX", 2026)).toEqual([]);
  });
});

describe("décompte des jours de congé", () => {
  it("compte les jours ouvrables : du lundi au samedi", () => {
    // Lundi 5 au dimanche 18 octobre 2026 : 12 jours ouvrables.
    expect(jourSemaine("2026-10-05")).toBe(1);
    expect(joursDecomptes("2026-10-05", "2026-10-18", SANS_FERIE)).toBe(1200);
  });

  it("compte les jours ouvrés : les jours travaillés de l'entreprise", () => {
    expect(joursDecomptes("2026-10-05", "2026-10-18", { ...SANS_FERIE, decompte: "ouvres" })).toBe(1000);
  });

  it("ne décompte pas un férié", () => {
    // Du lundi 3 au samedi 8 août 2026, avec la fête de l'indépendance le vendredi 7.
    expect(joursDecomptes("2026-08-03", "2026-08-08", { ...SANS_FERIE, feries: new Set(["2026-08-07"]) })).toBe(500);
  });

  it("retire les demi-journées", () => {
    expect(joursDecomptes("2026-10-05", "2026-10-07", SANS_FERIE, { debut: true })).toBe(250);
    expect(joursDecomptes("2026-10-05", "2026-10-07", SANS_FERIE, { debut: true, fin: true })).toBe(200);
    expect(joursDecomptes("2026-10-05", "2026-10-05", SANS_FERIE, { fin: true })).toBe(50);
    expect(joursDecomptes("2026-10-05", "2026-10-05", SANS_FERIE, { debut: true, fin: true })).toBe(50);
  });

  it("rend zéro pour une période à l'envers ou un dimanche seul", () => {
    expect(joursDecomptes("2026-10-07", "2026-10-05", SANS_FERIE)).toBe(0);
    expect(joursDecomptes("2026-10-11", "2026-10-11", SANS_FERIE)).toBe(0);
  });
});

describe("solde de congés", () => {
  it("compte les mois de service entiers", () => {
    expect(moisComplets("2026-01-15", "2026-10-06")).toBe(8);
    expect(moisComplets("2026-01-15", "2026-10-15")).toBe(9);
    expect(moisComplets("2026-10-06", "2026-10-01")).toBe(0);
  });

  it("acquiert 2,2 jours par mois en Côte d'Ivoire, en centièmes entiers", () => {
    expect(regleConges("CI").centiemesParMois).toBe(220);
    const s = calculerSolde({ depuis: "2025-10-06", aujourdhui: "2026-10-06", centiemesParMois: 220, reprise: 0, ajustements: 0, pris: 1000, enAttente: 300 });
    expect(s.acquis).toBe(2640);
    expect(s.solde).toBe(1640);
    expect(s.apresDemandes).toBe(1340);
    expect(Number.isInteger(s.solde)).toBe(true);
  });

  it("part d'une reprise et y ajoute les majorations", () => {
    const s = calculerSolde({ depuis: "2026-07-01", aujourdhui: "2026-10-06", centiemesParMois: 220, reprise: 1250, ajustements: 200, pris: 0, enAttente: 0 });
    expect(s.solde).toBe(1250 + 3 * 220 + 200);
  });

  it("affiche les jours sans flottant visible", () => {
    expect(formatJours(2640)).toBe("26,4 j");
    expect(formatJours(50)).toBe("0,5 j");
    expect(formatJours(100)).toBe("1 j");
  });
});

describe("chevauchement", () => {
  it("bornes incluses", () => {
    expect(chevauche({ debut: "2026-10-05", fin: "2026-10-09" }, { debut: "2026-10-09", fin: "2026-10-12" })).toBe(true);
    expect(chevauche({ debut: "2026-10-05", fin: "2026-10-08" }, { debut: "2026-10-09", fin: "2026-10-12" })).toBe(false);
  });
});

describe("état d'un jour au registre", () => {
  const base: ContexteJour = {
    jour: "2026-10-06",
    aujourdhui: "2026-10-07",
    maintenant: "10:00",
    heureArrivee: "08:00",
    tolerance: 15,
    joursTravailles: [1, 2, 3, 4, 5],
    feries: new Map([["2026-08-07", "Fête de l'indépendance"]]),
    contrat: { debut: "2026-01-01", fin: null },
  };

  it("présent, avec ou sans retard", () => {
    expect(etatDuJour({ ...base, presence: { arrivee: "08:05", derniere: "17:00" } })).toEqual({ etat: "present", arrivee: "08:05", derniere: "17:00", retard: 0 });
    expect(etatDuJour({ ...base, presence: { arrivee: "08:40", derniere: "17:00" } })).toMatchObject({ etat: "present", retard: 40 });
  });

  it("absent un jour travaillé passé, sans pointage ni congé", () => {
    expect(etatDuJour(base)).toEqual({ etat: "absent" });
  });

  it("congé, férié, repos, hors contrat", () => {
    expect(etatDuJour({ ...base, conge: "maladie" })).toEqual({ etat: "conge", nature: "maladie" });
    expect(etatDuJour({ ...base, jour: "2026-08-07" })).toEqual({ etat: "ferie", libelle: "Fête de l'indépendance" });
    expect(etatDuJour({ ...base, jour: "2026-10-04" })).toEqual({ etat: "repos" });
    expect(etatDuJour({ ...base, jour: "2025-12-31" })).toEqual({ etat: "hors_contrat" });
  });

  it("ne dit pas « absent » avant l'heure, ni pour un jour à venir", () => {
    expect(etatDuJour({ ...base, jour: "2026-10-07", maintenant: "08:10" })).toEqual({ etat: "avenir" });
    expect(etatDuJour({ ...base, jour: "2026-10-07", maintenant: "09:00" })).toEqual({ etat: "absent" });
    expect(etatDuJour({ ...base, jour: "2026-10-08" })).toEqual({ etat: "avenir" });
  });

  it("une présence pointée l'emporte, même un jour férié", () => {
    expect(etatDuJour({ ...base, jour: "2026-08-07", presence: { arrivee: "09:00", derniere: "12:00" } }).etat).toBe("present");
  });
});

describe("congés : gestes permis", () => {
  const AUJOURDHUI = "2026-12-01";
  const aucun = { valider: false, administrer: false };
  const valideur = { valider: true, administrer: false };
  const administrateur = { valider: false, administrer: true };

  it("le collaborateur retire le sien tant qu'il n'a pas commencé, rien d'autre", () => {
    expect(gestesConge({ statut: "demande", debut: "2026-12-02", sien: true }, aucun, AUJOURDHUI)).toEqual({ decider: false, modifier: false, annuler: true, supprimer: false });
    expect(gestesConge({ statut: "approuve", debut: "2026-12-02", sien: true }, aucun, AUJOURDHUI).annuler).toBe(true);
    // Commencé, même en attente : c'est au responsable.
    expect(gestesConge({ statut: "demande", debut: "2026-12-01", sien: true }, aucun, AUJOURDHUI).annuler).toBe(false);
    expect(gestesConge({ statut: "approuve", debut: "2026-12-05", sien: false }, aucun, AUJOURDHUI)).toEqual({ decider: false, modifier: false, annuler: false, supprimer: false });
  });

  it("qui accorde décide et annule un congé en cours, sans modifier ni supprimer", () => {
    expect(gestesConge({ statut: "demande", debut: "2026-11-20", sien: false }, valideur, AUJOURDHUI)).toEqual({ decider: true, modifier: false, annuler: true, supprimer: false });
    expect(gestesConge({ statut: "approuve", debut: "2026-11-20", sien: false }, valideur, AUJOURDHUI)).toEqual({ decider: false, modifier: false, annuler: true, supprimer: false });
    expect(gestesConge({ statut: "refuse", debut: "2026-11-20", sien: false }, valideur, AUJOURDHUI).annuler).toBe(false);
  });

  it("qui administre modifie et annule tout congé en cours, même entamé, et supprime quel que soit le statut", () => {
    expect(gestesConge({ statut: "approuve", debut: "2026-11-20", sien: false }, administrateur, AUJOURDHUI)).toEqual({ decider: false, modifier: true, annuler: true, supprimer: true });
    expect(gestesConge({ statut: "demande", debut: "2026-12-10", sien: false }, administrateur, AUJOURDHUI)).toEqual({ decider: false, modifier: true, annuler: true, supprimer: true });
    for (const statut of ["refuse", "annule"]) {
      expect(gestesConge({ statut, debut: "2026-11-20", sien: false }, administrateur, AUJOURDHUI)).toEqual({ decider: false, modifier: false, annuler: false, supprimer: true });
    }
  });
});

describe("pointages : correction", () => {
  const base = { jour: "2026-11-30", arrivee: "08:05", depart: "17:10", motif: "Oubli de départ" };
  it("accepte une correction motivée, départ facultatif", () => {
    expect(refusCorrectionPointage(base, "2026-12-01")).toBeNull();
    expect(refusCorrectionPointage({ ...base, depart: null }, "2026-12-01")).toBeNull();
  });
  it("refuse heures mal formées ou inversées, motif absent, jour à venir", () => {
    expect(refusCorrectionPointage({ ...base, arrivee: "8h05" }, "2026-12-01")).toMatch(/HH:MM/);
    expect(refusCorrectionPointage({ ...base, depart: "07:00" }, "2026-12-01")).toMatch(/précéder/);
    expect(refusCorrectionPointage({ ...base, motif: " a " }, "2026-12-01")).toMatch(/motif/);
    expect(refusCorrectionPointage({ ...base, jour: "2026-12-02" }, "2026-12-01")).toMatch(/à venir/);
  });
});

describe("horaires datés et pause", () => {
  const origine: Horaire = { des: null, heureArrivee: "08:00", heureDepart: "17:00", pauseDebut: null, pauseFin: null };
  const reglement: Horaire = { des: "2027-01-01", heureArrivee: "08:30", heureDepart: "17:00", pauseDebut: "12:30", pauseFin: "13:30" };

  it("juge chaque jour sur les horaires en vigueur ce jour-là", () => {
    expect(horaireDu([origine, reglement], "2026-12-31")).toBe(origine);
    expect(horaireDu([origine, reglement], "2027-01-01")).toBe(reglement);
    expect(horaireDu([origine, reglement], "2027-03-15")).toBe(reglement);
  });

  it("déduit la pause du temps de travail, pour sa seule partie comprise dans la plage", () => {
    expect(minutesJournee(reglement)).toBe(450);
    expect(minutesJournee(origine)).toBe(540);
    expect(minutesTravaillees("11:30", "14:30", reglement)).toBe(120);
    expect(minutesTravaillees("13:00", "15:00", reglement)).toBe(90);
    expect(minutesTravaillees("08:30", "12:00", reglement)).toBe(210);
    expect(minutesTravaillees("12:30", "13:30", reglement)).toBe(0);
  });

  it("refuse des horaires incohérents", () => {
    expect(refusHoraire(reglement)).toBeNull();
    expect(refusHoraire(origine)).toBeNull();
    expect(refusHoraire({ ...reglement, pauseFin: null })).toMatch(/début et la fin/);
    expect(refusHoraire({ ...reglement, pauseFin: "12:00" })).toMatch(/suivre/);
    expect(refusHoraire({ ...reglement, pauseDebut: "08:00" })).toMatch(/entre/);
    expect(refusHoraire({ ...reglement, heureDepart: "08:00" })).toMatch(/départ/);
  });

  it("coupe la journée du planning en deux autour de la pause", () => {
    expect(plagesParDefaut(reglement, [1])).toEqual([
      { jour: 1, debutMinutes: 510, finMinutes: 750 },
      { jour: 1, debutMinutes: 810, finMinutes: 1020 },
    ]);
    expect(plagesParDefaut(origine, [1])).toEqual([{ jour: 1, debutMinutes: 480, finMinutes: 1020 }]);
  });
});
