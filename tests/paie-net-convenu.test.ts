import { describe, expect, it } from "vitest";

import { BAREME_ITS_2024, brutPourNet, calculerBulletinPaie, salaireBaseDe, type BaremePaie } from "@/modules/paie/calcul";
import { articlesContrat, type DonneesContrat } from "@/modules/personnes/contrats";

/** Salaire convenu en net : le brut se déduit, et le bulletin retombe sur le net. */
const bulletin = (salaireBase: number, partsFiscales: number, bareme: BaremePaie) =>
  calculerBulletinPaie({ salaireBase, primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, partsFiscales }, bareme);

/** Ancien calcul : impôt sur le brut moins la retraite, ni CMU ni RICF. */
const ANCIEN: BaremePaie = {
  cnpsRetraiteSalarieBp: 630,
  cnpsRetraitePatronalBp: 770,
  cnpsPlafondMensuel: 3_375_000,
  prestationsFamilialesBp: 575,
  accidentTravailBp: 200,
  tranchesImpot: [
    { seuil: 75_000, tauxBp: 150 },
    { seuil: 240_000, tauxBp: 500 },
    { seuil: 800_000, tauxBp: 1_000 },
  ],
};

describe("du net convenu au brut", () => {
  it("fait l'aller-retour sur un salaire calculé à la main", () => {
    // 300 000 de brut, 1 part : − 18 900 CNPS − 500 CMU − 39 000 ITS = 241 600.
    expect(bulletin(300_000, 10, BAREME_ITS_2024).net).toBe(241_600);
    const brut = brutPourNet(241_600, BAREME_ITS_2024, 10);
    expect(bulletin(brut, 10, BAREME_ITS_2024).net).toBe(241_600);
    expect(Math.abs(brut - 300_000)).toBeLessThanOrEqual(2);
  });

  it("retombe au franc près sur CHAQUE net, sans en sauter un seul", () => {
    for (const bareme of [BAREME_ITS_2024, ANCIEN]) {
      for (const parts of [10, 25, 50]) {
        // Tous les francs autour des seuils de tranche, puis un balayage large.
        const nets = [1, 2, 499, 500, 501];
        for (const centre of [69_775, 200_000, 610_000, 1_700_000, 2_400_000]) for (let d = -300; d <= 300; d++) nets.push(centre + d);
        for (let n = 1_000; n < 12_000_000; n += 17_389) nets.push(n);
        for (const net of nets) {
          const obtenu = bulletin(brutPourNet(net, bareme, parts), parts, bareme).net;
          if (obtenu !== net) throw new Error(`net ${net}, ${parts} parts : bulletin à ${obtenu}`);
        }
      }
    }
  });

  it("garde le plus petit brut quand plusieurs donnent le même net", () => {
    for (const net of [150_000, 241_600, 777_777]) {
      const brut = brutPourNet(net, BAREME_ITS_2024, 10);
      for (let b = brut - 40; b < brut; b++) expect(bulletin(b, 10, BAREME_ITS_2024).net).not.toBe(net);
    }
  });

  it("à net égal, plus de parts demandent moins de brut", () => {
    expect(brutPourNet(300_000, BAREME_ITS_2024, 30)).toBeLessThan(brutPourNet(300_000, BAREME_ITS_2024, 10));
  });

  it("refuse un net nul, à virgule, ou hors de portée du barème", () => {
    expect(() => brutPourNet(0, BAREME_ITS_2024)).toThrow(/supérieur à zéro/);
    expect(() => brutPourNet(1_000.5, BAREME_ITS_2024)).toThrow();
    expect(() => brutPourNet(99_999_999_999, BAREME_ITS_2024)).toThrow(/Aucun salaire brut/);
  });

  it("laisse un salaire convenu en brut tel quel", () => {
    expect(salaireBaseDe({ salaireBase: 180_000, netConvenu: null }, BAREME_ITS_2024, 10)).toBe(180_000);
    expect(salaireBaseDe({ salaireBase: 1, netConvenu: 241_600 }, BAREME_ITS_2024, 10)).toBe(brutPourNet(241_600, BAREME_ITS_2024, 10));
  });
});

describe("contrat de travail", () => {
  const donnees: DonneesContrat = {
    modele: "cdi", entreprise: "Société Exemple", formeJuridique: null, capitalSocial: null, devise: "XOF", siege: null, rccm: null, identifiantFiscal: null,
    numeroEmployeurSocial: null, signataireNom: "Personne Exemple", signataireQualite: "Gérant", civilite: null, sexe: null, nom: "Collaborateur Exemple", matricule: "EX-1",
    dateNaissance: null, lieuNaissance: null, nationalite: null, adresse: null, numeroCnps: null, poste: "Comptable", categorie: null, service: null, lieuTravail: "Abidjan",
    debut: "2027-01-04", fin: null, motifCdd: null, essaiMois: 0, dureeHebdo: 40, salaireBase: 300_000, avantages: null, clausesParticulieres: null,
  };
  const remuneration = (d: DonneesContrat) => articlesContrat(d).find((a) => a.titre === "Rémunération")!.paragraphes[0];

  it("écrit le net convenu et le brut qui lui correspond", () => {
    expect(remuneration(donnees)).toMatch(/salaire mensuel brut de base de 300 000/);
    const net = remuneration({ ...donnees, netConvenu: 241_600 });
    expect(net).toMatch(/salaire mensuel net de 241 600/);
    expect(net).toMatch(/brut de base de 300 000/);
  });
});
