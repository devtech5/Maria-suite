import { describe, expect, it } from "vitest";

import { decoderFichierProject, ecrireMspdi, lireMspdi } from "@/modules/projets/planificateur-mspdi";
import {
  Calendrier,
  JOURS_OUVRES_DEFAUT,
  calculerPlanning,
  chargeParRessource,
  completerAvancement,
  courbeAvancement,
  ecrireLien,
  faitUneBoucle,
  lireJoursOuvres,
  prevuAu,
  refusLigne,
  type LienPlanning,
  type LignePlanning,
} from "@/modules/projets/planificateur-regles";

const tache = (id: string, duree: number, plus: Partial<LignePlanning> = {}): LignePlanning => ({
  id,
  parentId: null,
  rang: Number(id.replace(/\D/g, "")) || 0,
  titre: `Tâche ${id}`,
  jalon: false,
  duree,
  pasAvant: null,
  avancement: 0,
  debutReel: null,
  finReelle: null,
  cout: null,
  refDebut: null,
  refFin: null,
  ...plus,
});
const lien = (a: string, b: string, type: LienPlanning["type"] = "fd", decalage = 0): LienPlanning => ({ predecesseurId: a, successeurId: b, type, decalage });

// Lundi 4 janvier 2027, semaine de six jours.
const LUNDI = "2027-01-04";
const cal = (feries: string[] = []) => new Calendrier(LUNDI, JOURS_OUVRES_DEFAUT, new Set(feries));
const dates = (lignes: LignePlanning[], liens: LienPlanning[] = [], feries: string[] = []) => {
  const p = calculerPlanning(lignes, liens, cal(feries), LUNDI);
  return Object.fromEntries(p.lignes.map((l) => [l.ligne.id, [l.debut, l.fin]]));
};

describe("calendrier du projet", () => {
  it("saute le dimanche et les fériés, dans les deux sens", () => {
    const c = cal(["2027-01-06"]);
    expect(c.jour(0)).toBe(LUNDI);
    expect(c.jour(2)).toBe("2027-01-07");
    expect(c.jour(5)).toBe("2027-01-11");
    expect(c.jour(-1)).toBe("2027-01-02");
    expect(c.rangDebut("2027-01-10")).toBe(5);
    expect(c.rangFin("2027-01-10")).toBe(4);
    expect(c.rangDebut("2026-12-31")).toBe(-3);
  });

  it("part du premier jour travaillé et refuse une semaine vide", () => {
    expect(new Calendrier("2027-01-03", JOURS_OUVRES_DEFAUT).jour(0)).toBe(LUNDI);
    expect(() => new Calendrier(LUNDI, [])).toThrow(/au moins un jour/);
    expect(lireJoursOuvres("5,1,1")).toEqual([1, 5]);
    expect(lireJoursOuvres("")).toBeNull();
    expect(lireJoursOuvres("8")).toBeNull();
  });
});

describe("dates calculées", () => {
  it("enchaîne fin à début, avec décalage et chevauchement", () => {
    expect(dates([tache("1", 3), tache("2", 2), tache("3", 2), tache("4", 1)], [lien("1", "2"), lien("1", "3", "fd", 2), lien("1", "4", "fd", -1)])).toEqual({
      "1": ["2027-01-04", "2027-01-06"],
      "2": ["2027-01-07", "2027-01-08"],
      "3": ["2027-01-09", "2027-01-11"],
      "4": ["2027-01-06", "2027-01-06"],
    });
  });

  it("tient les trois autres types de lien", () => {
    const d = dates([tache("1", 5), tache("2", 2), tache("3", 2), tache("4", 6)], [lien("1", "2", "dd", 1), lien("1", "3", "ff"), lien("2", "4", "df", 6)]);
    expect(d["2"]).toEqual(["2027-01-05", "2027-01-06"]);
    expect(d["3"]).toEqual(["2027-01-07", "2027-01-08"]);
    // Début de 2 au rang 1, +6 : la tâche 4 finit au rang 7 exclu.
    expect(d["4"]).toEqual(["2027-01-05", "2027-01-11"]);
  });

  it("respecte « pas avant le » et allonge les phases à leurs tâches", () => {
    const d = dates([tache("1", 1), tache("2", 2, { parentId: "1", pasAvant: "2027-01-10" }), tache("3", 1, { parentId: "1" })]);
    expect(d["2"]).toEqual(["2027-01-11", "2027-01-12"]);
    expect(d["1"]).toEqual(["2027-01-04", "2027-01-12"]);
  });

  it("place un jalon le soir de la dernière tâche qui y mène", () => {
    const d = dates([tache("1", 6), tache("2", 1, { jalon: true }), tache("3", 1)], [lien("1", "2"), lien("2", "3")]);
    expect(d["2"]).toEqual(["2027-01-09", "2027-01-09"]);
    expect(d["3"]).toEqual(["2027-01-11", "2027-01-11"]);
  });

  it("repousse la suite quand une tâche finit réellement plus tard", () => {
    const d = dates([tache("1", 2, { avancement: 100, debutReel: "2027-01-04", finReelle: "2027-01-08" }), tache("2", 1)], [lien("1", "2")]);
    expect(d["1"]).toEqual(["2027-01-04", "2027-01-08"]);
    expect(d["2"]).toEqual(["2027-01-09", "2027-01-09"]);
  });

  it("un jalon atteint garde la suite en place", () => {
    const atteint = { jalon: true, avancement: 100, debutReel: "2027-01-05", finReelle: "2027-01-05" };
    expect(dates([tache("1", 2), tache("2", 1, atteint), tache("3", 1)], [lien("1", "2"), lien("2", "3")])["3"][0]).toBe("2027-01-06");
    expect(dates([tache("2", 1, { ...atteint, debutReel: LUNDI, finReelle: LUNDI }), tache("3", 1)], [lien("2", "3")])["3"][0]).toBe(LUNDI);
  });

  it("refuse une boucle de dépendances", () => {
    const boucle = [lien("1", "2"), lien("2", "3"), lien("3", "1")];
    expect(faitUneBoucle(boucle)).toBe(true);
    expect(faitUneBoucle(boucle.slice(0, 2))).toBe(false);
    expect(() => dates([tache("1", 1), tache("2", 1), tache("3", 1)], boucle)).toThrow(/en rond/);
  });
});

describe("chemin critique", () => {
  it("donne la marge de chaque tâche et le chemin sans marge", () => {
    // 1(3) → 3(4) → 4(1) ; 2(2) → 4
    const p = calculerPlanning([tache("1", 3), tache("2", 2), tache("3", 4), tache("4", 1)], [lien("1", "3"), lien("3", "4"), lien("2", "4")], cal(), LUNDI);
    expect(p.duree).toBe(8);
    expect(p.lignes.map((l) => l.marge)).toEqual([0, 5, 0, 0]);
    expect(p.lignes.filter((l) => l.critique).map((l) => l.ligne.id)).toEqual(["1", "3", "4"]);
  });

  it("compte la marge à travers les liens début à début et fin à fin", () => {
    const p = calculerPlanning([tache("1", 2), tache("2", 6), tache("3", 1)], [lien("1", "2", "dd", 1), lien("3", "2", "ff")], cal(), LUNDI);
    const marges = Object.fromEntries(p.lignes.map((l) => [l.ligne.id, l.marge]));
    // 1 commence au rang 0 pour que 2 commence au rang 1 : aucune marge.
    expect(marges).toEqual({ "1": 0, "2": 0, "3": 6 });
  });

  it("signale le retard et l'écart à la référence", () => {
    const p = calculerPlanning([tache("1", 3, { refDebut: LUNDI, refFin: "2027-01-05" })], [], cal(), "2027-01-07");
    expect(p.lignes[0]).toMatchObject({ enRetard: true, ecartRef: 1 });
  });
});

describe("avancement", () => {
  it("pondère par la durée, ou par les montants quand toutes les tâches en ont un", () => {
    const fait = { avancement: 100, debutReel: LUNDI, finReelle: LUNDI };
    expect(calculerPlanning([tache("1", 1, fait), tache("2", 3)], [], cal(), LUNDI).avancement).toBe(25);
    expect(calculerPlanning([tache("1", 1, { ...fait, cout: 900 }), tache("2", 3, { cout: 100 })], [], cal(), LUNDI).avancement).toBe(90);
    expect(calculerPlanning([tache("1", 1, { ...fait, cout: 900 }), tache("2", 3)], [], cal(), LUNDI).avancement).toBe(25);
  });

  it("n'affiche 100 % que si tout est fini", () => {
    const p = calculerPlanning([tache("1", 999, { avancement: 100, debutReel: LUNDI, finReelle: "2030-03-14" }), tache("2", 1)], [], cal(), LUNDI);
    expect(p.avancement).toBe(99);
  });

  it("complète les dates réelles et refuse l'incohérent", () => {
    expect(completerAvancement({ avancement: 40, debutReel: null, finReelle: null }, LUNDI, "2027-01-08")).toEqual({ avancement: 40, debutReel: LUNDI, finReelle: null });
    expect(completerAvancement({ avancement: 100, debutReel: null, finReelle: null }, "2027-02-01", "2027-01-08")).toEqual({ avancement: 100, debutReel: "2027-01-08", finReelle: "2027-01-08" });
    expect(() => completerAvancement({ avancement: 50, debutReel: null, finReelle: LUNDI }, LUNDI, "2027-01-08")).toThrow(/100 %/);
    expect(() => completerAvancement({ avancement: 50, debutReel: "2027-01-09", finReelle: null }, LUNDI, "2027-01-08")).toThrow(/à venir/);
    expect(() => completerAvancement({ avancement: 101, debutReel: null, finReelle: null }, LUNDI, "2027-01-08")).toThrow(/pourcentage/);
  });

  it("trace la courbe prévue sur la référence et la réelle sur les relevés", () => {
    const c = cal();
    const p = calculerPlanning([tache("1", 6, { refDebut: LUNDI, refFin: "2027-01-09" }), tache("2", 6)], [lien("1", "2")], c, "2027-01-12");
    expect(prevuAu(p, c, "2027-01-06")).toBe(2_500);
    expect(prevuAu(p, c, "2027-02-06")).toBe(10_000);
    const courbe = courbeAvancement(p, c, [{ jour: "2027-01-08", avancementBp: 3_000 }], "2027-01-12");
    expect(courbe.map((x) => [x.prevu, x.reel])).toEqual([
      [0, 0],
      [5_000, 3_000],
      [10_000, 3_000],
    ]);
  });
});

describe("charge des ressources", () => {
  it("additionne les tâches simultanées et compte les jours de surcharge", () => {
    const c = cal();
    const p = calculerPlanning([tache("1", 3), tache("2", 2), tache("3", 1, { jalon: true })], [], c, LUNDI);
    const [r] = chargeParRessource(
      p,
      ["1", "2", "3"].map((ligneId) => ({ ligneId, membreId: null, nom: ligneId === "1" ? "Équipe A" : "équipe a ", charge: 60 })),
      c,
    );
    expect(r).toMatchObject({ taches: 2, joursCentiemes: 300, joursSurcharge: 2 });
    expect(r.semaines.get(LUNDI)).toBe(120);
  });

  it("ne voit pas de surcharge dans une équipe de trois sur une seule tâche", () => {
    const c = cal();
    const p = calculerPlanning([tache("1", 3), tache("2", 1)], [], c, LUNDI);
    const equipe = { ligneId: "1", membreId: null, nom: "Maçons", charge: 300 };
    expect(chargeParRessource(p, [equipe], c)[0]).toMatchObject({ capacite: 300, joursSurcharge: 0 });
    expect(chargeParRessource(p, [equipe, { ...equipe, ligneId: "2", charge: 100 }], c)[0].joursSurcharge).toBe(1);
    // Une personne de l'équipe du projet, elle, n'a que 100 %.
    expect(chargeParRessource(p, [{ ...equipe, membreId: "m1" }], c)[0]).toMatchObject({ capacite: 100, joursSurcharge: 3 });
  });
});

describe("saisie", () => {
  it("refuse les lignes illisibles", () => {
    const bon = { titre: "Coffrage", jalon: false, duree: 3, pasAvant: null, cout: null, notes: "" };
    expect(refusLigne(bon)).toBeNull();
    expect(refusLigne({ ...bon, titre: " " })).toMatch(/nom/);
    expect(refusLigne({ ...bon, duree: 0 })).toMatch(/Durée/);
    expect(refusLigne({ ...bon, duree: NaN })).toMatch(/Durée/);
    expect(refusLigne({ ...bon, pasAvant: "2027-02-30" })).toMatch(/date/);
    expect(refusLigne({ ...bon, cout: -1 })).toMatch(/Montant|montant/);
    expect(ecrireLien("1.2", "fd", 0)).toBe("1.2");
    expect(ecrireLien("1.2", "dd", 3)).toBe("1.2DD+3j");
    expect(ecrireLien("1.2", "fd", -2)).toBe("1.2FD−2j");
  });
});

// ------------------------------------------------------------- MS Project

const ligneDe = (l: Pick<LignePlanning, "titre" | "jalon" | "duree" | "avancement" | "cout" | "refDebut" | "refFin">) => ({ titre: l.titre, jalon: l.jalon, duree: l.duree, avancement: l.avancement, cout: l.cout, refDebut: l.refDebut, refFin: l.refFin });

describe("échange avec MS Project (XML)", () => {
  const lignes = [
    tache("1", 1, { titre: "Fondations & <semelles>" }),
    tache("2", 6, { parentId: "1", cout: 1_500_000, avancement: 100, debutReel: LUNDI, finReelle: "2027-01-09", refDebut: LUNDI, refFin: "2027-01-09" }),
    tache("3", 4, { parentId: "1", cout: 250_000, avancement: 25, debutReel: "2027-01-11" }),
    tache("4", 1, { titre: "Fin des fondations", jalon: true }),
    tache("5", 5, { pasAvant: "2027-02-01" }),
  ];
  const liens = [lien("2", "3"), lien("3", "4"), lien("4", "5", "fd", 2), lien("2", "5", "dd", -1)];
  const c = cal(["2027-01-20"]);
  const xml = ecrireMspdi({
    nom: "Villa « A » & B",
    planning: calculerPlanning(lignes, liens, c, "2027-01-12"),
    liens,
    affectations: [
      { ligneId: "2", membreId: null, nom: "Équipe maçonnerie", charge: 300 },
      { ligneId: "3", membreId: null, nom: "Équipe maçonnerie", charge: 50 },
    ],
    notes: new Map([["2", "Béton dosé à 350 kg/m³"]]),
    debut: LUNDI,
    joursOuvres: JOURS_OUVRES_DEFAUT,
    feries: new Map([["2027-01-20", "Férié d'essai"]]),
  });

  it("fait l'aller-retour sans rien perdre", () => {
    const lu = lireMspdi(xml, "2027-01-12");
    expect(lu.debut).toBe(LUNDI);
    expect(lu.joursOuvres).toEqual(JOURS_OUVRES_DEFAUT);
    expect(lu.lignes.map(ligneDe)).toEqual(lignes.map(ligneDe));
    expect(lu.lignes.map((l) => l.parentUid)).toEqual([null, "1", "1", null, null]);
    expect(lu.lignes[1].notes).toBe("Béton dosé à 350 kg/m³");
    expect(lu.liens).toHaveLength(4);
    expect(lu.liens).toEqual(expect.arrayContaining(liens));
    expect(lu.affectations).toEqual([
      { uid: "2", nom: "Équipe maçonnerie", charge: 300 },
      { uid: "3", nom: "Équipe maçonnerie", charge: 50 },
    ]);
    const recalcule = calculerPlanning(
      lu.lignes.map((l, i) => ({ ...l, id: l.uid, parentId: l.parentUid, rang: i })),
      lu.liens,
      c,
      "2027-01-12",
    );
    expect(recalcule.fin).toBe(calculerPlanning(lignes, liens, c, "2027-01-12").fin);
  });

  const fichier = (taches: string, plus = "") => `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><StartDate>2027-01-04T08:00:00</StartDate><MinutesPerDay>480</MinutesPerDay><Tasks>${taches}</Tasks>${plus}</Project>`;
  const t = (uid: number, niveau: number, plus = "") => `<Task><UID>${uid}</UID><Name>T${uid}</Name><OutlineLevel>${niveau}</OutlineLevel><Start>2027-01-04T08:00:00</Start><Duration>PT12H0M0S</Duration>${plus}</Task>`;

  it("écarte la ligne de résumé du projet et arrondit les demi-journées", () => {
    const lu = lireMspdi(fichier(t(0, 0) + t(1, 1)), LUNDI);
    expect(lu.lignes).toHaveLength(1);
    expect(lu.lignes[0].duree).toBe(2);
    expect(lu.remarques.join()).toMatch(/arrondie/);
  });

  it("traduit « après la phase » en « après chacune de ses tâches »", () => {
    const lu = lireMspdi(fichier(t(1, 1) + t(2, 2) + t(3, 2) + t(4, 1, "<PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink>")), LUNDI);
    expect(lu.liens).toEqual([lien("2", "4", "fd", 1), lien("3", "4", "fd", 1)]);
  });

  it("refuse ce qui n'est pas un planning lisible", () => {
    expect(() => lireMspdi("<html></html>", LUNDI)).toThrow(/n'est pas un planning/);
    expect(() => lireMspdi(fichier(t(1, 1)).slice(0, -5), LUNDI)).toThrow(/abîmé/);
    expect(() => lireMspdi('<!DOCTYPE x [<!ENTITY a "b">]><Project/>', LUNDI)).toThrow(/DTD/);
    expect(() => lireMspdi(fichier(""), LUNDI)).toThrow(/aucune tâche/);
    expect(() => decoderFichierProject(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]))).toThrow(/\.mpp/);
    expect(decoderFichierProject(new Uint8Array([0xff, 0xfe, 0x3c, 0, 0x61, 0]))).toBe("<a");
  });
});
