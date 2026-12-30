import { describe, expect, it } from "vitest";

import { enRetard, etatContrat, peutRepondre, trierRecommandations, type Priorite, type StatutRecommandation } from "@/modules/consultants/regles";

describe("cabinets consultants", () => {
  it("annonce le terme d'un contrat dans le préavis, jour du terme compris", () => {
    expect(etatContrat(null, "2026-12-30", 30)).toBe("sans_terme");
    expect(etatContrat("2027-01-30", "2026-12-30", 30)).toBe("en_cours");
    expect(etatContrat("2027-01-29", "2026-12-30", 30)).toBe("bientot");
    expect(etatContrat("2026-12-30", "2026-12-30", 30)).toBe("bientot");
    expect(etatContrat("2026-12-29", "2026-12-30", 30)).toBe("expire");
  });
  it("n'est en retard que le lendemain de l'échéance, et seulement ouverte", () => {
    expect(enRetard("2026-12-30", true, "2026-12-30")).toBe(false);
    expect(enRetard("2026-12-29", true, "2026-12-30")).toBe(true);
    expect(enRetard("2026-12-29", false, "2026-12-30")).toBe(false);
  });
  it("laisse le responsable déclarer appliquée, jamais écarter ni rouvrir", () => {
    const responsable = { userId: "u", consulter: false, gerer: false };
    expect(peutRepondre(responsable, "u", "faite")).toBe(true);
    expect(peutRepondre(responsable, "u", "ecartee")).toBe(false);
    expect(peutRepondre(responsable, "u", "a_faire")).toBe(false);
    expect(peutRepondre(responsable, "autre", "faite")).toBe(false);
    expect(peutRepondre({ ...responsable, gerer: true }, null, "ecartee")).toBe(true);
  });
  it("trie : à appliquer d'abord, par échéance puis priorité", () => {
    const r = (id: string, statut: StatutRecommandation, echeance: string | null, priorite: Priorite) => ({ id, statut, echeance, priorite });
    const liste = [r("faite", "faite", "2026-01-01", "haute"), r("basse", "a_faire", null, "basse"), r("haute", "a_faire", null, "haute"), r("datee", "a_faire", "2027-01-01", "basse")];
    expect(trierRecommandations(liste).map((x) => x.id)).toEqual(["datee", "haute", "basse", "faite"]);
  });
});
