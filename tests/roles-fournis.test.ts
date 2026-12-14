import { describe, expect, it } from "vitest";

import { administreRolesFournis, cleDuRoleDetache, presetRole, TOUS_LES_DROITS } from "@/lib/droits/catalogue";

describe("rôles fournis", () => {
  it("ne s'administrent que par qui détient tous les droits", () => {
    expect(administreRolesFournis(new Set(TOUS_LES_DROITS))).toBe(true);
    expect(administreRolesFournis(new Set(presetRole("responsable_informatique")!.droits))).toBe(true);
    expect(administreRolesFournis(new Set(presetRole("gerant")!.droits))).toBe(false);
  });

  it("prend une clé libre, qui n'est celle d'aucun préréglage", () => {
    expect(cleDuRoleDetache("secretaire", new Set())).toBe("secretaire-modifie");
    expect(cleDuRoleDetache("secretaire", new Set(["secretaire-modifie", "secretaire-modifie-2"]))).toBe("secretaire-modifie-3");
    expect(presetRole(cleDuRoleDetache("gerant", new Set()))).toBeUndefined();
  });
});
