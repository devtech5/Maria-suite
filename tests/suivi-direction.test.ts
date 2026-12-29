import { describe, expect, it } from "vitest";

import { auPlan, comparerSuivi, enRetard, libelleAuPlan, reprise, statutEffectif, vueSuivi } from "@/modules/planning/suivi-regles";

const LUNDI = "2026-10-05";

describe("plan d'action de la semaine", () => {
  it("une ligne y figure de sa première semaine à celle où elle se clôt", () => {
    expect(auPlan({ jour: "2026-10-11", closeJour: null }, LUNDI)).toBe(true);
    expect(auPlan({ jour: "2026-10-12", closeJour: null }, LUNDI)).toBe(false);
    expect(auPlan({ jour: "2026-09-28", closeJour: null }, LUNDI)).toBe(true);
    expect(auPlan({ jour: "2026-09-28", closeJour: "2026-10-05" }, LUNDI)).toBe(true);
    expect(auPlan({ jour: "2026-09-28", closeJour: "2026-10-04" }, LUNDI)).toBe(false);
  });
  it("signale la reprise et le retard", () => {
    expect([reprise({ jour: "2026-10-04", closeJour: null }, LUNDI), reprise({ jour: LUNDI, closeJour: null }, LUNDI)]).toEqual([true, false]);
    expect(enRetard({ echeance: "2026-10-05", statut: "en_cours" }, "2026-10-06")).toBe(true);
    expect(enRetard({ echeance: "2026-10-06", statut: "en_cours" }, "2026-10-06")).toBe(false);
    expect(enRetard({ echeance: "2026-10-05", statut: "realisee" }, "2026-10-06")).toBe(false);
  });
  it("le statut suit la tâche du responsable", () => {
    expect(statutEffectif("en_attente", "terminee")).toBe("realisee");
    expect(statutEffectif("en_attente", "en_cours")).toBe("en_cours");
    expect(statutEffectif("bloquee", "en_cours")).toBe("bloquee");
    expect(statutEffectif("en_attente", null)).toBe("en_attente");
    expect(libelleAuPlan("en_attente")).toBe("À faire");
  });
  it("range l'urgent d'abord, puis par échéance", () => {
    const l = (priorite: string, echeance: string | null) => ({ priorite, echeance, jour: LUNDI });
    expect([l("normale", null), l("normale", "2026-10-07"), l("urgente", null)].sort(comparerSuivi).map((x) => [x.priorite, x.echeance])).toEqual([["urgente", null], ["normale", "2026-10-07"], ["normale", null]]);
    expect(vueSuivi("n'importe")).toBe("plan");
  });
});
