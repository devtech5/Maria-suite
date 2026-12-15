import { describe, expect, it } from "vitest";

import { articlesContrat, comparutionEmployeur, comparutionSalarie, essaiParDefaut, modelePourContrat, montantContrat, refusContrat, type DonneesContrat } from "@/modules/personnes/contrats";

const base: DonneesContrat = {
  modele: "cdi",
  entreprise: "MARIA GROUP",
  formeJuridique: "SARL",
  capitalSocial: 1_000_000,
  devise: "XOF",
  siege: "Cocody, Abidjan",
  rccm: "CI-ABJ-2020-B-12345",
  identifiantFiscal: "2012345A",
  numeroEmployeurSocial: "123456",
  signataireNom: "Aya Danielle",
  signataireQualite: "Gérante",
  civilite: "Mme",
  sexe: "F",
  nom: "KOUASSI Awa",
  matricule: "S0007",
  dateNaissance: "1995-04-12",
  lieuNaissance: "Bouaké",
  nationalite: "ivoirienne",
  adresse: "Yopougon",
  numeroCnps: "9988776",
  poste: "Comptable",
  categorie: "Techniciens supérieurs et cadres moyens",
  service: "Finances",
  lieuTravail: "Abidjan",
  debut: "2026-02-01",
  fin: null,
  motifCdd: null,
  essaiMois: 3,
  dureeHebdo: 40,
  salaireBase: 350_000,
  avantages: null,
  clausesParticulieres: null,
};

const texte = (d: DonneesContrat) => articlesContrat(d).flatMap((a) => [a.titre, ...a.paragraphes]).join("\n");

describe("contrat de travail ivoirien", () => {
  it("met le salaire en chiffres et en lettres", () => {
    expect(montantContrat(350_000, "XOF")).toBe("350 000 FCFA (Trois cent cinquante mille francs CFA)");
  });

  it("reprend l'identité de l'employeur et du salarié, au féminin", () => {
    expect(comparutionEmployeur(base)).toContain("MARIA GROUP, SARL, au capital de 1 000 000 FCFA");
    expect(comparutionEmployeur(base)).toContain("représentée par Aya Danielle, en sa qualité de Gérante");
    const s = comparutionSalarie(base);
    expect(s).toContain("Madame KOUASSI Awa, née le 12 avril 1995 à Bouaké");
    expect(s).toContain("ci-après dénommée « La Salariée »");
  });

  it("CDI : essai, durée légale, congés 2,2 jours, Code du travail 2015", () => {
    const t = texte(base);
    expect(t).toContain("conclu pour une durée indéterminée");
    expect(t).toContain("période d'essai de trois (3) mois");
    expect(t).toContain("40 heures par semaine, durée légale");
    expect(t).toContain("(2,2) par mois");
    expect(t).toContain("loi n° 2015-532 du 20 juillet 2015");
    expect(t).not.toMatch(/\bille\b/);
  });

  it("CDD : terme, motif, deux ans au plus ; sans essai, pas d'article d'essai", () => {
    const t = texte({ ...base, modele: "cdd", fin: "2026-07-31", motifCdd: "surcroît d'activité", essaiMois: 0 });
    expect(t).toContain("du 1 février 2026 au 31 juillet 2026, pour le motif suivant : surcroît d'activité");
    expect(t).not.toContain("Période d'essai");
    expect(t).toContain("faute lourde ou de force majeure");
  });

  it("stage : convention, gratification, pas de CNPS dans la comparution", () => {
    const d = { ...base, modele: "stage" as const, fin: "2026-05-31", salaireBase: 50_000 };
    expect(articlesContrat(d)[0].titre).toBe("Objet");
    expect(texte(d)).toContain("gratification mensuelle de 50 000 FCFA");
    expect(comparutionSalarie(d)).not.toContain("CNPS");
  });

  it("ajoute les clauses particulières en article, paragraphe par paragraphe", () => {
    const a = articlesContrat({ ...base, clausesParticulieres: "Véhicule de service.\n\nTéléphone de fonction." });
    const c = a.find((x) => x.titre === "Clauses particulières");
    expect(c?.paragraphes).toEqual(["Véhicule de service.", "Téléphone de fonction."]);
    expect(a.at(-1)?.titre).toBe("Dispositions générales");
  });

  it("propose modèle et essai selon la fiche", () => {
    expect(modelePourContrat("essai")).toBe("cdi");
    expect(essaiParDefaut("cadre_superieur")).toBe(3);
    expect(essaiParDefaut("maitrise")).toBe(2);
    expect(essaiParDefaut(null)).toBe(1);
  });

  it("refuse ce que le droit ou la fiche ne permettent pas", () => {
    const ok = { actif: true, modele: "cdd" as const, debut: "2026-01-01", fin: "2027-12-31", essaiMois: 1, dureeHebdo: 40, salaireBase: 100_000, signataireNom: "A", signataireQualite: "B", lieuTravail: "Abidjan", clausesParticulieres: null };
    expect(refusContrat(ok)).toBeNull();
    expect(refusContrat({ ...ok, fin: "2028-01-02" })).toMatch(/deux ans/);
    expect(refusContrat({ ...ok, fin: null })).toMatch(/date de fin/);
    expect(refusContrat({ ...ok, essaiMois: 4 })).toMatch(/0 à 3/);
    expect(refusContrat({ ...ok, salaireBase: 0 })).toMatch(/zéro/);
    expect(refusContrat({ ...ok, modele: "stage", salaireBase: 0 })).toBeNull();
  });
});
