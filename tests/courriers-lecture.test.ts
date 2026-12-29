import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { texteDeDocumentXml } from "@/lib/texte-fichier";
import { analyserCourrier, lireLieuEtDate, reconstituer, type LigneLue } from "@/modules/courriers/lecture";

const LETTRE = [
  "ENTREPRISE BÂTI PLUS",
  "Tél. : 07 00 00 00 00",
  "Abidjan, le 22 décembre 2026",
  "À",
  "Madame la Directrice des ressources humaines",
  "MARIA GROUP",
  "V/Réf. : 12/2026",
  "Objet : Demande de deux postes",
  "Madame la Directrice,",
  "Nous sollicitons deux postes de travail.",
  "Veuillez agréer, Madame la Directrice, nos salutations distinguées.",
  "Awa Koné",
  "La Cheffe de projet",
  "P.J. : devis du matériel",
].join("\n");

describe("ranger un courrier importé dans le modèle", () => {
  it("range chaque ligne, et montre ce qu'elle écarte", () => {
    expect(analyserCourrier(LETTRE)).toEqual({
      lieu: "Abidjan",
      dateCourrier: "2026-12-22",
      destinataire: "Madame la Directrice des ressources humaines\nMARIA GROUP",
      objet: "Demande de deux postes",
      corps: "Madame la Directrice,\nNous sollicitons deux postes de travail.\nVeuillez agréer, Madame la Directrice, nos salutations distinguées.\nP.J. : devis du matériel",
      signataire: "Awa Koné",
      fonction: "Cheffe de projet",
      ecarte: ["Tél. : 07 00 00 00 00", "V/Réf. : 12/2026", "ENTREPRISE BÂTI PLUS"],
    });
  });

  it("ne perd aucune ligne, quelle que soit la forme", () => {
    const textes = [LETTRE, "Note au personnel\nLe dépôt ouvre à 8 h.\nMerci à tous.", "Yamoussoukro, le 1er mars 2026\nSociété SOCOCE\nMonsieur,\nBonjour.\nCordialement,\nYao Kouassi", "Objet : Congé\nTexte seul"];
    for (const t of textes) {
      const r = analyserCourrier(t);
      const rendu = [r.destinataire, r.objet, r.corps, r.signataire, r.fonction, ...r.ecarte].join("\n");
      for (const l of t.split("\n")) {
        if (l === "À" || lireLieuEtDate(l)) continue;
        expect(rendu, l).toContain(l.replace(/^Objet : /, "").replace(/^La /, ""));
      }
    }
  });

  it("sans objet, part de la formule d'appel ; destinataire placé avant la date", () => {
    const r = analyserCourrier("Awa Koné\nMonsieur le Directeur Général\nSOCOCE\nAbidjan, le 03/02/2026\nMonsieur le Directeur Général,\nJe vous écris.\nCordialement,\nAwa Koné");
    expect(r).toMatchObject({ destinataire: "Monsieur le Directeur Général\nSOCOCE", dateCourrier: "2026-02-03", objet: null, signataire: "Awa Koné", ecarte: ["Awa Koné"] });
    expect(r.corps.startsWith("Monsieur le Directeur Général,\nJe vous écris.")).toBe(true);
  });

  it("un texte sans structure devient le corps, entier", () => {
    expect(analyserCourrier("Bonjour à tous.\nRéunion lundi.")).toMatchObject({ corps: "Bonjour à tous.\nRéunion lundi.", objet: null, destinataire: null, ecarte: [] });
    expect(analyserCourrier("").corps).toBe("");
  });

  it("lit les dates usuelles et refuse les fausses", () => {
    expect(lireLieuEtDate("Abidjan, le 1er octobre 2026")).toEqual({ lieu: "Abidjan", date: "2026-10-01" });
    expect(lireLieuEtDate("Fait à Grand-Bassam, le lundi 5 août 2026.")).toEqual({ lieu: "Grand-Bassam", date: "2026-08-05" });
    expect(lireLieuEtDate("Le 12/01/2027")).toEqual({ lieu: null, date: "2027-01-12" });
    expect(lireLieuEtDate("Abidjan, le 31/02/2026")).toBeNull();
    expect(lireLieuEtDate("Le besoin est attendu pour le 11 janvier 2027 au plus tard")).toBeNull();
  });
});

describe("remonter les paragraphes d'une page", () => {
  const l = (texte: string, x0: number, x1: number, y0: number, page = 1): LigneLue => ({ texte, x0, x1, y0, y1: y0 + 20, page });
  it("joint les lignes pleines, sépare les courtes, recolle les mots coupés", () => {
    expect(
      reconstituer([
        l("Abidjan, le 22 décembre 2026", 700, 1000, 0),
        l("Direction des", 600, 760, 30),
        l("Nous sollicitons la mise à dispo-", 100, 990, 60),
        l("sition de deux postes, un rendez-", 100, 1000, 90),
        l("vous suivra.", 100, 300, 120),
        l("Merci.", 100, 200, 150),
      ]),
    ).toBe("Abidjan, le 22 décembre 2026\nDirection des\nNous sollicitons la mise à disposition de deux postes, un rendez-vous suivra.\nMerci.");
  });
  it("poursuit la phrase d'une page à l'autre", () => {
    expect(reconstituer([l("Le chantier se poursuit jusqu'au", 100, 1000, 900), l("mois de mars.", 100, 300, 40, 2)])).toBe("Le chantier se poursuit jusqu'au mois de mars.");
  });
});

describe("texte d'un Word", () => {
  it("ignore le texte supprimé en suivi des modifications et la copie de repli d'une zone de texte", () => {
    expect(texteDeDocumentXml('<w:p><w:del><w:r><w:delText xml:space="preserve">ancien</w:delText></w:r></w:del><w:r><w:t>nouveau</w:t></w:r><mc:Fallback><w:t>double</w:t></mc:Fallback></w:p>')).toBe("nouveau\n");
  });
});

describe("fichiers servis à la lecture optique", () => {
  it("sont ceux de la version installée", () => {
    const paquet = (f: string) => readFileSync(join(process.cwd(), "node_modules", f));
    for (const [servi, source] of [
      ["worker.min.js", "tesseract.js/dist/worker.min.js"],
      ["tesseract-core-lstm.wasm.js", "tesseract.js-core/tesseract-core-lstm.wasm.js"],
      ["tesseract-core-simd-lstm.wasm.js", "tesseract.js-core/tesseract-core-simd-lstm.wasm.js"],
      ["fra.traineddata.gz", "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz"],
    ]) {
      expect(readFileSync(join(process.cwd(), "public/ocr", servi)).equals(paquet(source)), servi).toBe(true);
    }
  });
});
