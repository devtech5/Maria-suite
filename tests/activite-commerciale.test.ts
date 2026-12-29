import { describe, expect, it } from "vitest";

import {
  FEUILLE_DE_ROUTE,
  OBJECTIFS_DEPART,
  PIECES_PASSATION,
  alerteEcheance,
  avancement,
  dansLesTemps,
  etapeEnRetard,
  heureDuRappel,
  heureDuRetard,
  jourDuParcours,
  lireObjectifs,
  lundiDe,
  piecesManquantes,
} from "@/modules/activite-commerciale/regles";
import { limiteRelanceDevis } from "@/modules/crm/regles";
import { estPrescripteur } from "@/modules/tiers/informations";

const a = (jour: string, heure: number, minute = 0) => ({ jour, heure, minute });

describe("semaine commerciale", () => {
  it("commence le lundi, dimanche compris dans la semaine qui finit", () => {
    expect(lundiDe("2026-12-28")).toBe("2026-12-28");
    expect(lundiDe("2027-01-03")).toBe("2026-12-28");
    expect(lundiDe("2027-01-04")).toBe("2027-01-04");
  });

  it("attend le rapport le vendredi avant 16 h 30", () => {
    const lundi = "2026-12-28";
    expect(dansLesTemps(lundi, a("2026-12-31", 23))).toBe(true);
    expect(dansLesTemps(lundi, a("2027-01-01", 16, 30))).toBe(true);
    expect(dansLesTemps(lundi, a("2027-01-01", 16, 31))).toBe(false);
    expect(dansLesTemps(lundi, a("2027-01-02", 8))).toBe(false);
  });

  it("rappelle de 15 h à 16 h 30, puis signale le retard jusqu'au dimanche", () => {
    expect(heureDuRappel(a("2027-01-01", 14, 59))).toBe(false);
    expect(heureDuRappel(a("2027-01-01", 15))).toBe(true);
    expect(heureDuRetard(a("2027-01-01", 16))).toBe(false);
    expect(heureDuRappel(a("2027-01-01", 17))).toBe(false);
    expect(heureDuRetard(a("2027-01-01", 17))).toBe(true);
    expect(heureDuRetard(a("2027-01-03", 9))).toBe(true);
    expect(heureDuRetard(a("2027-01-04", 9))).toBe(false);
  });
});

describe("objectifs", () => {
  it("n'accepte que des nombres entiers, tous présents", () => {
    expect(lireObjectifs((c) => OBJECTIFS_DEPART[c as keyof typeof OBJECTIFS_DEPART])).toEqual(OBJECTIFS_DEPART);
    expect(lireObjectifs(() => "-1")).toBeNull();
    expect(lireObjectifs((c) => (c === "devis" ? "" : "3"))).toBeNull();
  });

  it("arrondit l'avancement au-dessous et n'invente rien sans objectif", () => {
    expect(avancement(2, 3)).toBe(66);
    expect(avancement(12, 8)).toBe(150);
    expect(avancement(4, 0)).toBeNull();
  });
});

it("alerte sept jours avant l'échéance, et plus une fois le chantier écarté", () => {
  const r = { statut: "qualifie" as const, dateLimite: "2027-01-05" };
  expect(alerteEcheance(r, "2026-12-28")).toBeNull();
  expect(alerteEcheance(r, "2026-12-29")).toBe("proche");
  expect(alerteEcheance(r, "2027-01-06")).toBe("passee");
  expect(alerteEcheance({ ...r, statut: "ecarte" }, "2027-01-06")).toBeNull();
});

it("compte les jours d'intégration à partir de 1 et met en retard après la phase", () => {
  expect(jourDuParcours("2026-12-01", "2026-12-01")).toBe(1);
  expect(jourDuParcours("2026-12-01", "2026-12-30")).toBe(30);
  const premiere = { ...FEUILLE_DE_ROUTE[0], faitLe: null, faitPar: null };
  expect(etapeEnRetard(premiere, 30)).toBe(false);
  expect(etapeEnRetard(premiere, 31)).toBe(true);
  expect(etapeEnRetard({ ...premiere, faitLe: "2026-12-05" }, 31)).toBe(false);
});

it("nomme les pièces qui manquent au dossier de passation", () => {
  expect(piecesManquantes(PIECES_PASSATION.map((libelle, i) => ({ libelle, fournie: i > 0 })))).toEqual([PIECES_PASSATION[0]]);
});

it("reconnaît un prescripteur à son métier", () => {
  expect(estPrescripteur("Architecte")).toBe(true);
  expect(estPrescripteur(null)).toBe(false);
});

it("relance un devis après cinq jours ouvrés, week-end sauté", () => {
  expect(limiteRelanceDevis("2027-01-08")).toBe("2027-01-01");
  expect(limiteRelanceDevis("2027-01-06")).toBe("2026-12-30");
});
