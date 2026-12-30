import { describe, expect, it } from "vitest";

import { appliquerDecisionBilan, estRolePdg, presetRole, resoudreDroits, roleVoitBilan } from "@/lib/droits/catalogue";
import { entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import { bulletin, comparer, couverture, lireChoix, lireSaisies, moisDe, periode, plusFortes, pointPrecedent, type EntreeComparaison } from "@/modules/bilan/regles";
import { ecartBilan, evolution } from "@/modules/bilan/texte";

const e = (valeur: number | null, avant: number | null, plus: Partial<EntreeComparaison> = {}): EntreeComparaison => ({ valeur, avant, couverture: "complete", saisie: null, enCours: false, ...plus });

describe("périodes du bilan", () => {
  it("une année en cours se compare au même jour un an avant", () => {
    const p = periode(2027, "annee", "2027-05-14");
    expect(p).toMatchObject({ du: "2027-01-01", au: "2027-05-14", enCours: true });
    expect(pointPrecedent(p, "an")).toMatchObject({ du: "2026-01-01", au: "2026-05-14" });
  });
  it("une période finie se compare à une période entière", () => {
    expect(pointPrecedent(periode(2027, "t1", "2027-05-14"), "avant")).toMatchObject({ du: "2026-10-01", au: "2026-12-31", decoupage: "t4" });
    expect(pointPrecedent(periode(2028, "s1", "2029-01-01"), "an")).toMatchObject({ du: "2027-01-01", au: "2027-06-30" });
  });
  it("la période d'avant s'arrête au même nombre de jours, sans déborder", () => {
    expect(pointPrecedent(periode(2027, "t2", "2027-04-10"), "avant")).toMatchObject({ du: "2027-01-01", au: "2027-01-10" });
    // Le 2e trimestre a un jour de plus que le premier.
    expect(pointPrecedent(periode(2027, "t2", "2027-06-29"), "avant").au).toBe("2027-03-31");
  });
  it("le 29 février se compare au 28", () => {
    expect(pointPrecedent(periode(2028, "annee", "2028-02-29"), "an").au).toBe("2027-02-28");
  });
  it("liste les mois jusqu'au dernier jour compté", () => {
    expect(moisDe(periode(2027, "s2", "2027-09-02"))).toEqual(["2027-07", "2027-08", "2027-09"]);
  });
  it("lit une adresse, même fausse", () => {
    const j = "2027-05-14";
    expect(lireChoix({}, j)).toEqual({ exercice: 2027, decoupage: "annee", repere: "an" });
    expect(lireChoix({ exercice: "2031", periode: "constructor", repere: "avant" }, j)).toEqual({ exercice: 2027, decoupage: "annee", repere: "an" });
    // Le troisième trimestre n'a pas commencé.
    expect(lireChoix({ periode: "t3" }, j).decoupage).toBe("annee");
    expect(lireChoix({ exercice: "2026", periode: "t3", repere: "avant" }, j)).toEqual({ exercice: 2026, decoupage: "t3", repere: "avant" });
  });
  it("sait ce que l'application porte d'une période", () => {
    const d = "2026-12-10";
    expect(couverture({ du: "2026-01-01", au: "2026-05-14" }, d)).toBe("aucune");
    expect(couverture({ du: "2026-01-01", au: "2026-12-31" }, d)).toBe("partielle");
    expect(couverture({ du: "2027-01-01", au: "2027-03-31" }, d)).toBe("complete");
  });
});

describe("comparaison", () => {
  it("juge selon le sens qui est une bonne nouvelle", () => {
    expect(comparer("chiffre_affaires", e(120, 100))).toMatchObject({ etat: "compare", ecart: 20, pourcent: 20, sens: "mieux" });
    expect(comparer("creances", e(120, 100)).sens).toBe("moins_bien");
    expect(comparer("effectif", e(12, 10)).sens).toBe("neutre");
    expect(comparer("chiffre_affaires", e(1010, 1000)).sens).toBe("stable");
    // Un projet de plus sur cent compte : seul un montant a un seuil.
    expect(comparer("projets_livres", e(101, 100)).sens).toBe("mieux");
  });
  it("mesure un résultat passé du négatif au positif", () => {
    expect(comparer("resultat", e(50, -100))).toMatchObject({ ecart: 150, pourcent: 150, sens: "mieux" });
  });
  it("part de zéro sans inventer un pour cent", () => {
    const c = comparer("projets_livres", e(3, 0));
    expect(c).toMatchObject({ pourcent: null, sens: "mieux" });
    expect(evolution(c)).toBe("▲ 3");
    expect(ecartBilan(comparer("transformation", e(30, 25)))).toBe("+5 pts");
  });
  it("ne calcule aucun écart contre une période incomplète", () => {
    const partiel = comparer("chiffre_affaires", e(900, 90, { couverture: "partielle" }));
    expect(partiel).toMatchObject({ etat: "partiel", ecart: null, sens: null, avant: 90 });
    expect(evolution(partiel)).toBe("Point précédent incomplet");
    // Zéro sur une période inconnue n'est pas un chiffre.
    expect(comparer("chiffre_affaires", e(900, 0, { couverture: "aucune" }))).toMatchObject({ etat: "absent", avant: null, sens: null });
  });
  it("se sert de la saisie quand les données manquent, et seulement alors", () => {
    expect(comparer("chiffre_affaires", e(900, 90, { couverture: "partielle", saisie: 800 }))).toMatchObject({ etat: "compare", saisi: true, avant: 800, ecart: 100 });
    expect(comparer("chiffre_affaires", e(900, 850, { saisie: 800 }))).toMatchObject({ saisi: false, avant: 850 });
  });
  it("face à une année entière saisie, une année en cours dit la part atteinte, pas un recul", () => {
    const manque = { couverture: "aucune", saisie: 800, enCours: true } as const;
    const c = comparer("chiffre_affaires", e(200, 0, manque));
    expect(c).toMatchObject({ etat: "part", atteint: 25, sens: null });
    expect(evolution(c)).toBe("25 % atteint");
    expect(comparer("tresorerie", e(900, 0, manque))).toMatchObject({ etat: "compare", sens: "mieux" });
  });
});

describe("tendance", () => {
  const liste = (mieux: number, moins: number) => [
    ...Array.from({ length: mieux }, () => comparer("projets_livres", e(2, 1))),
    ...Array.from({ length: moins }, () => comparer("projets_livres", e(1, 2))),
  ];
  it("demande deux fois plus de bonnes nouvelles que de mauvaises", () => {
    expect(bulletin(liste(4, 2)).tendance).toBe("progres");
    expect(bulletin(liste(3, 2)).tendance).toBe("contraste");
    expect(bulletin(liste(1, 2)).tendance).toBe("recul");
    expect(bulletin([comparer("projets_livres", e(1, 1))]).tendance).toBe("stable");
    // Resté à zéro : rien à juger. Et trop peu de chiffres ne font pas une tendance.
    expect(bulletin([comparer("projets_livres", e(0, 0))]).tendance).toBe("inconnue");
    expect(bulletin(liste(1, 2), 6).tendance).toBe("inconnue");
    // Un chiffre neutre ne vote pas.
    expect(bulletin([comparer("effectif", e(5, 1))]).tendance).toBe("inconnue");
  });
  it("met l'évolution la plus forte en tête", () => {
    const l = [comparer("chiffre_affaires", e(110, 100)), comparer("encaissements", e(150, 100)), comparer("creances", e(200, 100))];
    expect(plusFortes(l, "mieux").map((c) => c.cle)).toEqual(["encaissements", "chiffre_affaires"]);
    expect(plusFortes(l, "moins_bien").map((c) => c.cle)).toEqual(["creances"]);
  });
});

describe("chiffres saisis", () => {
  const lire = (v: Record<string, string>) => lireSaisies((c) => v[c]);
  it("garde une case vide vide, et lit un montant espacé", () => {
    expect(lire({ chiffre_affaires: "125 000 000", resultat: "−3 000", effectif: "" })).toEqual({ chiffre_affaires: 125_000_000, resultat: -3000 });
  });
  it("refuse une virgule, un taux impossible, un effectif négatif", () => {
    expect(() => lire({ chiffre_affaires: "12,5" })).toThrow(/Chiffre d'affaires/);
    expect(() => lire({ transformation: "140" })).toThrow(/100 au plus/);
    expect(() => lire({ effectif: "-3" })).toThrow();
  });
});

describe("accès", () => {
  it("s'ouvre d'office à l'administrateur, à la PDG et aux associés, et à personne d'autre", () => {
    for (const cle of ["proprietaire", "responsable_informatique", "responsable_informatique-modifie", "pdg", "associe", "associe-modifie-2"]) expect(roleVoitBilan(cle), cle).toBe(true);
    for (const cle of ["gerant", "gerant_adjoint", "comptable", "assistante-de-la-pdg", "directeur-general", null]) expect(roleVoitBilan(cle), String(cle)).toBe(false);
    // Coché sur un rôle composé, le droit n'ouvre rien.
    expect(resoudreDroits({ cleRole: "assistante-de-la-pdg", estProprietaire: false, accords: ["bilan.consulter"] }).size).toBe(0);
    expect([estRolePdg("pdg"), estRolePdg("assistante-pdg"), estRolePdg("proprietaire")]).toEqual([true, false, false]);
  });
  it("la décision de la PDG passe avant le rôle, propriétaire compris", () => {
    const admin = resoudreDroits({ cleRole: "proprietaire", estProprietaire: true });
    expect(appliquerDecisionBilan(admin, undefined, false).has("bilan.consulter")).toBe(true);
    const sans = appliquerDecisionBilan(admin, false, false);
    expect([sans.has("bilan.consulter"), sans.size]).toEqual([false, admin.size - 1]);
    expect(appliquerDecisionBilan(new Set(), true, false).has("bilan.consulter")).toBe(true);
    // Un module coupé pour l'entreprise reste coupé.
    expect(appliquerDecisionBilan(new Set(), true, true).size).toBe(0);
  });
  it("l'associé voit le bilan, le gérant n'en a pas le droit", () => {
    expect(presetRole("associe")?.droits).toContain("bilan.consulter");
    expect(entreesMasqueesDuRole("associe")).not.toContain("/bilan");
    expect(presetRole("gerant")?.droits).not.toContain("bilan.consulter");
  });
});
