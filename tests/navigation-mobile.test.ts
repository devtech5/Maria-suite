import { describe, expect, it } from "vitest";

import { GROUPES_MODULES } from "@/lib/navigation";
import { ACTIONS_RAPIDES, actionsRapides, ongletActif, pastille } from "@/lib/navigation-mobile";

describe("ongletActif", () => {
  it("allume l'onglet de la page et de ses sous-pages", () => {
    expect(ongletActif("/accueil")).toBe("accueil");
    expect(ongletActif("/validations")).toBe("validations");
    expect(ongletActif("/messagerie/123")).toBe("messagerie");
  });

  it("n'allume rien ailleurs, ni sur un préfixe trompeur", () => {
    expect(ongletActif("/tresorerie")).toBeNull();
    expect(ongletActif("/messagerie-archive")).toBeNull();
  });
});

describe("actionsRapides", () => {
  it("ne garde que les actions dont l'entrée de menu est visible", () => {
    const actions = actionsRapides(new Set(["/taches", "/messagerie"]));
    expect(actions.map((a) => a.href)).toEqual(["/taches/rapport", "/taches", "/messagerie"]);
  });

  it("ne propose rien sans entrée visible", () => {
    expect(actionsRapides(new Set())).toEqual([]);
  });

  it("chaque action relève d'une entrée réelle du menu", () => {
    const toutes = GROUPES_MODULES.flatMap((g) => g.modules.map((m) => m.href));
    for (const a of ACTIONS_RAPIDES) expect(toutes).toContain(a.entree);
  });
});

describe("pastille", () => {
  it("se tait à zéro et plafonne à 99+", () => {
    expect(pastille(null)).toBeNull();
    expect(pastille(0)).toBeNull();
    expect(pastille(7)).toBe("7");
    expect(pastille(140)).toBe("99+");
  });
});
