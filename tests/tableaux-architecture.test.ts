import { describe, expect, it } from "vitest";

import { avancementFinitions, bilanPlans, lotDeFinition } from "@/modules/tableaux/architecture";

describe("lots de finition", () => {
  it("le poste du DQE l'emporte sur le titre", () => {
    expect(lotDeFinition("peinture", "Sous-couche")).toBe("peinture");
    expect(lotDeFinition("gros_oeuvre", "Réservations électricité")).toBeNull();
  });

  it.each([
    ["Carrelage R+1", "revetements"],
    ["Pose de la faïence", "revetements"],
    ["Peinture", "peinture"],
    ["Portes intérieures", "menuiserie"],
    ["Faux plafonds BA13", "faux_plafonds"],
    ["Électricité, 2e passe", "electricite"],
    ["Plomberie et sanitaires", "plomberie"],
    ["Transport des agglos", null],
    ["Portiques de levage", null],
    ["Fondations", null],
  ])("« %s » : %s", (titre, lot) => expect(lotDeFinition(null, titre)).toBe(lot));

  it("pèse par la durée dans un projet, puis chaque projet compte autant ; jamais 100 % avant la fin", () => {
    const t = (projetId: string, avancement: number, poids: number) => ({ projetId, projet: projetId, lot: "peinture", titre: "x", avancement, poids });
    expect(avancementFinitions([t("A", 100, 99), t("A", 0, 1)])).toMatchObject([{ taux: 99 }]);
    expect(avancementFinitions([t("A", 100, 50), t("B", 0, 1)])).toMatchObject([{ taux: 50, projets: [{ nom: "B" }, { nom: "A" }] }]);
    expect(avancementFinitions([])).toEqual([]);
  });
});

describe("avis sur les plans", () => {
  const vide = { aTransmettre: 0, enAttente: 0, favorables: 0, observations: 0, refuses: 0, total: 0 };
  it("l'avis de la pièce, sinon celui du bordereau", () => {
    expect(bilanPlans([{ statut: "traitee", mention: "visa", avis: "refuse", pieces: [{ avis: "bon_pour_execution" }, { avis: null }] }])).toEqual({ ...vide, favorables: 1, refuses: 1, total: 2 });
  });
  it("ignore l'annulé, l'envoi pour information, et ne suppose aucun avis sur un bordereau clos", () => {
    const pieces = [{ avis: null }];
    expect(bilanPlans([
      { statut: "annulee", mention: "avis", avis: null, pieces },
      { statut: "transmise", mention: "information", avis: null, pieces },
      { statut: "traitee", mention: "avis", avis: null, pieces },
    ])).toEqual(vide);
  });
});
