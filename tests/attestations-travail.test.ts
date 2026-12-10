import { describe, expect, it } from "vitest";

import { dateLongue, designation, estFeminin, phraseContrat, refusAttestation, texteAttestation } from "@/modules/personnes/attestations";

const base = {
  civilite: "Mme",
  sexe: "F",
  nom: "Aya DANIELLE",
  matricule: "MG-2602-003",
  poste: "Caissière",
  contrat: "cdi" as const,
  debut: "2026-02-01",
  fin: null,
  signataireNom: "Koffi Bernard",
  signataireQualite: "Gérant",
  entreprise: "MARIA GROUP",
};

describe("attestation de travail", () => {
  it("écrit la date en toutes lettres", () => {
    expect(dateLongue("2026-03-01")).toBe("1 mars 2026");
  });

  it("accorde au féminin selon le sexe, sinon la civilité", () => {
    expect(estFeminin({ civilite: null, sexe: "F" })).toBe(true);
    expect(estFeminin({ civilite: "Mme", sexe: "M" })).toBe(false);
    expect(estFeminin({ civilite: "Mlle", sexe: null })).toBe(true);
    expect(estFeminin({ civilite: null, sexe: null })).toBe(false);
  });

  it("désigne la personne par sa civilité", () => {
    expect(designation({ civilite: "M", sexe: null, nom: "Koffi BERNARD" })).toBe("Monsieur Koffi BERNARD");
    expect(designation({ civilite: null, sexe: "F", nom: "Aya" })).toBe("Madame Aya");
    expect(designation({ civilite: null, sexe: null, nom: "Yao" })).toBe("Yao");
  });

  it("dit le contrat et son terme", () => {
    expect(phraseContrat("cdi", null)).toBe("sous contrat à durée indéterminée");
    expect(phraseContrat("cdd", "2027-01-31")).toBe("sous contrat à durée déterminée, jusqu'au 31 janvier 2027");
    expect(phraseContrat("essai", "2026-05-01")).toBe("en période d'essai, jusqu'au 1 mai 2026");
  });

  it("compose le texte avec ce que la pièce a figé", () => {
    const [premier, second] = texteAttestation(base);
    expect(premier).toBe(
      "Je soussigné(e), Koffi Bernard, Gérant de MARIA GROUP, atteste que Madame Aya DANIELLE, matricule MG-2602-003, est employée au sein de notre entreprise depuis le 1 février 2026, en qualité de Caissière, sous contrat à durée indéterminée.",
    );
    expect(second).toContain("pour servir et valoir ce que de droit");
    expect(texteAttestation({ ...base, civilite: "M", sexe: "M" })[0]).toContain("est employé au sein");
  });

  it("refuse un collaborateur parti, pas encore arrivé, ou un signataire manquant", () => {
    const ok = { actif: true, debut: "2026-01-01", aujourdhui: "2026-12-10", signataireNom: "K", signataireQualite: "Gérant" };
    expect(refusAttestation(ok)).toBeNull();
    expect(refusAttestation({ ...ok, actif: false })).toMatch(/plus en poste/);
    expect(refusAttestation({ ...ok, debut: "2027-01-01" })).toMatch(/pas encore/);
    expect(refusAttestation({ ...ok, signataireNom: " " })).toMatch(/qui signe/);
    expect(refusAttestation({ ...ok, signataireQualite: "" })).toMatch(/qualité/);
  });
});
