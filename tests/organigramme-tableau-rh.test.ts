import { describe, expect, it } from "vitest";

import { construireArbre, enRetrait, profondeur, separerIsoles } from "@/modules/personnes/organigramme";
import { dureeLisible, indicateursRh, moisEntre, type FicheTableau } from "@/modules/personnes/tableau-rh";

const p = (id: string, superieurId: string | null) => ({ id, nom: id, poste: "P", service: null, superieurId });

describe("organigramme", () => {
  it("range chacun sous son supérieur et compte les équipes", () => {
    const arbre = construireArbre([p("dg", null), p("daf", "dg"), p("compta", "daf"), p("rh", "dg")]);
    expect(arbre).toHaveLength(1);
    expect(arbre[0].personne.id).toBe("dg");
    expect(arbre[0].equipe).toBe(3);
    expect(arbre[0].enfants.map((n) => n.personne.id)).toEqual(["daf", "rh"]);
    expect(profondeur(arbre)).toBe(3);
  });

  it("met à la racine qui n'a pas de supérieur en poste, et rompt une boucle sans perdre personne", () => {
    const arbre = construireArbre([p("a", "parti"), p("b", "c"), p("c", "b")]);
    const ids = (ns: typeof arbre): string[] => ns.flatMap((n) => [n.personne.id, ...ids(n.enfants)]);
    expect(ids(arbre).sort()).toEqual(["a", "b", "c"]);
    expect(arbre.map((n) => n.personne.id)).toContain("a");
  });

  it("met à part qui n'a ni supérieur ni équipe, sauf si personne n'a d'équipe", () => {
    const noms = (ns: ReturnType<typeof construireArbre>) => ns.map((n) => n.personne.id);
    const { tetes, isoles } = separerIsoles(construireArbre([p("pdg", null), p("assistante", "pdg"), p("gardien", null)]));
    expect([noms(tetes), noms(isoles)]).toEqual([["pdg"], ["gardien"]]);
    const seuls = separerIsoles(construireArbre([p("a", null), p("b", null)]));
    expect([noms(seuls.tetes), noms(seuls.isoles)]).toEqual([["a", "b"], []]);
  });

  it("met les responsables sur une ligne, et un rang plus bas qui n'encadre pas", () => {
    const q = (id: string, poste: string, superieurId: string | null) => ({ ...p(id, superieurId), poste });
    const [pdg] = construireArbre([
      q("pdg", "PDG", null),
      q("assistante", "Assistant(e) de direction", "pdg"),
      q("comptable", "Comptable", "pdg"),
      q("commercial", "Commercial(e)", "assistante"),
      q("accueil", "Réceptionniste", "assistante"),
      q("info", "Responsable Informatique", "assistante"),
      q("projet", "Responsable projet", "assistante"),
      q("archi", "Architecte d'intérieur", "projet"),
      q("tech", "Technicien BTP", "projet"),
    ]);
    const assistante = pdg.enfants[0];
    expect([...enRetrait(pdg.enfants)]).toEqual(["comptable"]);
    expect(assistante.enfants.map((n) => n.personne.id)).toEqual(["projet", "info", "accueil", "commercial"]);
    expect([...enRetrait(assistante.enfants)].sort()).toEqual(["accueil", "commercial"]);
    expect(enRetrait(assistante.enfants[0].enfants).size).toBe(0);
  });
});

const f = (plus: Partial<FicheTableau>): FicheTableau => ({ contrat: "cdi", debut: "2020-01-01", fin: null, finPeriodeEssai: null, sexe: null, dateNaissance: null, service: null, numeroCnps: "1", salaireBase: 100_000, ...plus });

describe("tableau de bord RH", () => {
  it("compte mois révolus", () => {
    expect(moisEntre("2020-01-15", "2020-02-14")).toBe(0);
    expect(moisEntre("2020-01-15", "2020-02-15")).toBe(1);
    expect(dureeLisible(51)).toBe("4 ans 3 mois");
    expect(dureeLisible(7)).toBe("7 mois");
  });

  it("calcule les indicateurs en entiers", () => {
    const jour = "2026-12-15";
    const ind = indicateursRh(
      [
        f({ sexe: "F", dateNaissance: "1990-06-01", service: "RH" }),
        f({ sexe: "M", contrat: "cdd", debut: "2026-03-01", fin: "2027-01-10", service: "RH", numeroCnps: null }),
        f({ contrat: "cdd", debut: "2025-01-01", fin: "2026-12-01", finPeriodeEssai: null, salaireBase: 50_001 }),
        f({ contrat: "essai", debut: "2026-12-01", fin: "2027-01-31", finPeriodeEssai: "2026-12-31" }),
      ],
      jour,
    );
    expect(ind.effectif).toBe(4);
    expect([ind.femmes, ind.hommes, ind.sexeInconnu]).toEqual([1, 1, 2]);
    expect(ind.echeances60).toBe(2);
    expect(ind.contratsExpires).toBe(1);
    expect(ind.essaisEnCours).toBe(1);
    expect(ind.essais30).toBe(1);
    expect(ind.sansCnps).toBe(1);
    expect(ind.masseSalariale).toBe(350_001);
    expect(ind.embauchesAnnee).toBe(2);
    expect(ind.embauches.at(-1)).toEqual({ mois: "2026-12", valeur: 1 });
    expect(ind.parService[0]).toEqual({ libelle: "RH", valeur: 2 });
    expect(ind.ageMoyen).toBe(36);
    expect(Number.isInteger(ind.ancienneteMoyenneMois)).toBe(true);
  });
});
