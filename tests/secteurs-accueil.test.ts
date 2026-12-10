import { describe, expect, it } from "vitest";

import { GROUPES_MODULES, ORDRE_SECTEURS_ACCUEIL, ordonnerSecteurs } from "@/lib/navigation";

describe("secteurs de l'accueil", () => {
  it("met la finance en tête", () => {
    expect(ordonnerSecteurs(GROUPES_MODULES)[0].cle).toBe("finance");
  });

  it("garde tous les domaines, sans en perdre ni en doubler", () => {
    const ordonnes = ordonnerSecteurs(GROUPES_MODULES).map((g) => g.cle);
    expect([...ordonnes].sort()).toEqual(GROUPES_MODULES.map((g) => g.cle).sort());
  });

  it("nomme chaque domaine existant dans l'ordre des secteurs", () => {
    for (const g of GROUPES_MODULES) expect(ORDRE_SECTEURS_ACCUEIL as readonly string[]).toContain(g.cle);
  });

  it("range un domaine inconnu à la fin, dans son ordre d'origine", () => {
    const ordonnes = ordonnerSecteurs([{ cle: "x" }, { cle: "equipe" }, { cle: "y" }, { cle: "finance" }]);
    expect(ordonnes.map((g) => g.cle)).toEqual(["finance", "equipe", "x", "y"]);
  });
});
