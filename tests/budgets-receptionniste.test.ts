import { beforeEach, describe, expect, it, vi } from "vitest";

const compte = vi.hoisted(() => ({ masquees: [] as string[] }));
vi.mock("@/lib/auth/dal", () => ({
  exigerEntreprise: async () => ({ organizationId: "o", userId: "u", estProprietaire: false, entreesMasquees: compte.masquees }),
}));
vi.mock("@/lib/droits/garde", () => ({ droitsActifs: async () => new Set(["budgets.consulter", "budgets.preparer"]) }));
vi.mock("@/modules/budgets/budgets", () => ({
  departementDuCompte: async () => ({ id: "s", libelle: "Administration" }),
  creerBudgetPour: async () => "b",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { DROITS_DE_TOUS, PRESETS_ROLES, TOUS_LES_DROITS, avecDroitsDeTous } from "@/lib/droits/catalogue";
import { FAMILLES_POSTES, droitsDuPoste } from "@/lib/droits/roles-postes";
import { categorieDuRole, entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import { cheminMasque, groupesVisibles } from "@/lib/navigation";
import { accesBudgets } from "@/modules/budgets/acces";
import { creerBudget } from "@/modules/budgets/actions";
import { CARTES, INDICATEURS, composer } from "@/modules/tableaux/composition";

const SERVICE = "01a12ab8-7c29-721f-9bf5-41383e416059";
const ROLES = ["receptionniste", "receptionniste-modifie", "secretaire-receptionniste"];

describe("la réceptionniste n'a pas les budgets (29 décembre 2026)", () => {
  beforeEach(() => {
    compte.masquees = [];
  });

  it.each(ROLES)("%s : ni menu, ni page, même par l'adresse", (cle) => {
    const masquees = entreesMasqueesDuRole(cle);
    const droits = avecDroitsDeTous(new Set(droitsDuPoste("Réceptionniste")));
    const menu = groupesVisibles(droits, ["budgets", "tresorerie", "presences", "visiteurs", "planning"], masquees).flatMap((g) => g.modules.map((m) => m.href));
    expect(menu).not.toContain("/budgets");
    // Le bon de caisse lui est retiré depuis le 30 décembre 2026.
    expect(menu).not.toContain("/tresorerie/caisse");
    expect(menu).toEqual(expect.arrayContaining(["/presences", "/visiteurs", "/planning"]));
    for (const page of ["/budgets", `/budgets/${SERVICE}`, "/budgets/depenses"]) expect(cheminMasque(page, masquees), page).toBe(true);
  });

  it("rien des budgets sur son tableau de bord, même avec tous les droits", () => {
    const t = composer(categorieDuRole("receptionniste"), { droits: new Set(TOUS_LES_DROITS), moduleOuvert: () => true, masquees: entreesMasqueesDuRole("receptionniste") });
    const liens = [...t.indicateurs.map((c) => INDICATEURS[c].href), ...t.cartes.map((c) => CARTES[c].href), ...t.raccourcis.map((r) => r.href)];
    expect(liens.length).toBeGreaterThan(0);
    expect(liens).not.toContain("/budgets");
  });

  it("les autres rôles gardent l'entrée", () => {
    const autres = [...PRESETS_ROLES.map((r) => r.cle as string), "pdg", ...FAMILLES_POSTES.map((f) => f.cle)].filter((cle) => categorieDuRole(cle) !== "reception" && cle !== "reception");
    expect(autres.length).toBeGreaterThan(10);
    for (const cle of autres) expect(entreesMasqueesDuRole(cle), cle).not.toContain("/budgets");
    expect(DROITS_DE_TOUS).toContain("budgets.consulter");
  });

  it("une action appelée depuis un autre écran est refusée", async () => {
    expect((await accesBudgets()).consulter).toBe(true);
    expect((await creerBudget(SERVICE, 2027)).ok).toBe(true);
    compte.masquees = entreesMasqueesDuRole("receptionniste");
    expect((await accesBudgets()).consulter).toBe(false);
    expect(await creerBudget(SERVICE, 2027)).toEqual({ ok: false, message: "Budget introuvable." });
  });
});
