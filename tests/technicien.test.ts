import { describe, expect, it } from "vitest";

import { FICHE_VIDE } from "@/modules/projets/journal-fiche";
import { ETAPES, MATERIEL, POINTS_CONTROLE, chiffresDesFiches, conclusion, echeances, manquesAuDemarrage, phaseEnRetard, refusPoints, reserveEnRetard, type FicheDuJour, type PointControle } from "@/modules/technicien/regles";

const faites = (...phases: string[]) => ETAPES.filter((e) => phases.includes(e.phase)).map((e) => ({ cle: e.cle, faiteLe: "2026-12-10", par: "X" }));
const toutPresent = Object.fromEntries(MATERIEL.map((m) => [m.cle, "present" as const]));

describe("préparation", () => {
  it("quinze jours d'études puis sept de planification, le premier jour compté", () => {
    expect(echeances("2026-12-01")).toEqual({ etudes: "2026-12-15", planification: "2026-12-22" });
    expect(phaseEnRetard("2026-12-01", [], "2026-12-15")).toBeNull();
    expect(phaseEnRetard("2026-12-01", [], "2026-12-16")).toBe("etudes");
    expect(phaseEnRetard("2026-12-01", faites("etudes"), "2026-12-22")).toBeNull();
    expect(phaseEnRetard("2026-12-01", faites("etudes"), "2026-12-23")).toBe("planification");
  });

  it("prêt seulement avec l'avis, les études, la planification et les protections", () => {
    const pret = { etapes: faites("etudes", "planification"), avis: "favorable" as const, materiel: toutPresent };
    expect(manquesAuDemarrage(pret)).toEqual([]);
    expect(manquesAuDemarrage({ ...pret, avis: null })).toHaveLength(1);
    expect(manquesAuDemarrage({ ...pret, avis: "defavorable" })).toHaveLength(1);
    expect(manquesAuDemarrage({ ...pret, etapes: faites("etudes") })[0]).toMatch(/6 étapes/);
    expect(manquesAuDemarrage({ ...pret, materiel: { ...toutPresent, casques: "manquant" } })[0]).toMatch(/casques/);
    // Un harnais ne sert à rien de plain-pied ; un appareil de contrôle absent n'empêche pas de démarrer.
    expect(manquesAuDemarrage({ ...pret, materiel: { ...toutPresent, harnais: "sans_objet", topographie: "manquant" } })).toEqual([]);
  });
});

describe("rapport de la semaine", () => {
  const vide: FicheDuJour = { jour: "2026-12-28", arretIntemperies: false, effectifOuvriers: 0, effectifEncadrement: 0, effectifSousTraitants: 0, avancement: null, incidents: null, materiels: [], fiche: null };
  const ligne = (executee: number) => ({ designation: "Béton de semelle", unite: "m3", prevue: 20_000, executee });

  it("ne compte pas deux fois les ouvriers d'un jour qui porte les deux fiches", () => {
    const c = chiffresDesFiches(
      "2026-12-28",
      "2026-12-30",
      [
        { ...vide, effectifOuvriers: 8, effectifEncadrement: 1 },
        { ...vide, fiche: { ...FICHE_VIDE, personnel: [{ fonction: "Maçon", hommes: 7, femmes: 0, observation: null }] } },
        { ...vide, jour: "2026-12-29", effectifOuvriers: 5, arretIntemperies: true, avancement: 12, incidents: "Pluie" },
      ],
      new Map(),
    );
    expect(c).toMatchObject({ joursTenus: 2, journeesHomme: 14, effectifMax: 9, joursIntemperies: 1, avancement: 12, joursSansFiche: ["2026-12-30"] });
    expect(c.incidents).toEqual([{ jour: "2026-12-29", texte: "Pluie" }]);
  });

  it("additionne les quantités d'un même ouvrage, et reprend l'antérieur au cumul", () => {
    const c = chiffresDesFiches(
      "2026-12-28",
      "2027-01-03",
      [
        { ...vide, fiche: { ...FICHE_VIDE, travaux: [ligne(3_000)] }, materiels: [{ sens: "livre", designation: "Ciment", quantite: 10_000, unite: "sac" }] },
        { ...vide, jour: "2026-12-29", fiche: { ...FICHE_VIDE, travaux: [{ ...ligne(2_000), designation: "béton de  semelle" }] }, materiels: [{ sens: "consomme", designation: "Ciment", quantite: 4_000, unite: "sac" }] },
      ],
      new Map([["béton de semelle|m3", 5_000]]),
    );
    expect(c.travaux).toEqual([{ designation: "Béton de semelle", unite: "m3", prevue: 20_000, semaine: 5_000, cumul: 10_000 }]);
    expect(c.approvisionnements).toHaveLength(1);
    expect(c.joursSansFiche).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("une semaine sans fiche rend des zéros", () => {
    expect(chiffresDesFiches("2026-12-28", "2026-12-28", [], new Map())).toMatchObject({ joursTenus: 0, effectifMax: 0, avancement: null });
  });
});

describe("contrôles", () => {
  const points = (resultat: PointControle["resultat"], observation: string | null = null): PointControle[] => POINTS_CONTROLE.reception.map((libelle) => ({ libelle, resultat, observation }));

  it("exige tous les points, et l'explication d'un défaut", () => {
    expect(refusPoints("reception", points("conforme"))).toBeNull();
    expect(refusPoints("reception", points("conforme").slice(1))).toMatch(/chaque point/);
    expect(refusPoints("reception", points("sans_objet"))).toMatch(/au moins un/);
    expect(refusPoints("reception", points("non_conforme"))).toMatch(/réserve/);
    expect(refusPoints("reception", points("non_conforme", "Fissure"))).toBeNull();
  });

  it("conclut selon la nature", () => {
    expect(conclusion("reception", points("conforme"))).toBe("Réception sans réserve");
    expect(conclusion("reception", [...points("conforme"), { libelle: "x", resultat: "non_conforme", observation: "y" }])).toBe("Réception avec 1 réserve");
    expect(conclusion("qualite", points("conforme"))).toBe("Conforme");
  });

  it("une réserve est en retard le lendemain de son échéance, tant qu'elle n'est pas levée", () => {
    expect(reserveEnRetard({ leveeLe: null, echeance: "2026-12-29" }, "2026-12-29")).toBe(false);
    expect(reserveEnRetard({ leveeLe: null, echeance: "2026-12-29" }, "2026-12-30")).toBe(true);
    expect(reserveEnRetard({ leveeLe: "2026-12-31", echeance: "2026-12-29" }, "2027-01-02")).toBe(false);
  });
});
