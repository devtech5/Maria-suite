import { describe, expect, it } from "vitest";

import { lienDeNavigation, requeteSuivie } from "@/lib/activite";
import { empreinteFichier, estJeton, substituerJetons } from "@/lib/televersements-commun";

const enTetes = (...noms: string[]) => new Headers(Object.fromEntries(noms.map((n) => [n, "1"])));
const lien = (href: string, attributs: { target?: string; download?: boolean } = {}) => ({
  href,
  target: attributs.target ?? "",
  hasAttribute: (nom: string) => nom === "download" && Boolean(attributs.download),
});
const ici = { href: "https://maria.test/taches?vue=liste", origin: "https://maria.test" };

describe("barre d'activité : quelles requêtes l'allument", () => {
  it("une navigation ou une action serveur parties juste après un geste", () => {
    expect(requeteSuivie(enTetes("rsc"), 50, 800)).toBe(true);
    expect(requeteSuivie(enTetes("next-action"), 700, 800)).toBe(true);
  });

  it("pas une interrogation de fond, partie sans geste récent", () => {
    expect(requeteSuivie(enTetes("next-action"), 5_000, 800)).toBe(false);
  });

  it("pas un préchargement de lien, ni une requête étrangère à Next", () => {
    expect(requeteSuivie(enTetes("rsc", "next-router-prefetch"), 10, 800)).toBe(false);
    expect(requeteSuivie(enTetes("rsc", "next-router-segment-prefetch"), 10, 800)).toBe(false);
    expect(requeteSuivie(enTetes("content-type"), 10, 800)).toBe(false);
  });
});

describe("barre d'activité : quels liens l'allument", () => {
  it("un autre écran de l'application", () => {
    expect(lienDeNavigation(lien("/projets"), ici)).toBe(true);
    expect(lienDeNavigation(lien("https://maria.test/taches?vue=tableau"), ici)).toBe(true);
  });

  it("pas la page où l'on est, ni une ancre, ni un autre site, ni un nouvel onglet", () => {
    expect(lienDeNavigation(lien("/taches?vue=liste"), ici)).toBe(false);
    expect(lienDeNavigation(lien("/taches?vue=liste#bas"), ici)).toBe(false);
    expect(lienDeNavigation(lien("https://exemple.com/"), ici)).toBe(false);
    expect(lienDeNavigation(lien("/projets", { target: "_blank" }), ici)).toBe(false);
  });

  it("pas un fichier, une impression ou un téléchargement", () => {
    expect(lienDeNavigation(lien("/fichiers/a/b.pdf?sig=x"), ici)).toBe(false);
    expect(lienDeNavigation(lien("/imprimer/piece/1"), ici)).toBe(false);
    expect(lienDeNavigation(lien("/contacts/export", { download: true }), ici)).toBe(false);
  });
});

describe("envoi préalable des fichiers : ce que le navigateur substitue", () => {
  const fichier = { name: "plan.pdf", size: 1234, type: "application/pdf", lastModified: 1_700_000_000_000 };

  it("reconnaît un fichier à son empreinte, pas à l'objet qui le porte", () => {
    expect(empreinteFichier({ ...fichier })).toBe(empreinteFichier(fichier));
    expect(empreinteFichier({ ...fichier, size: 1235 })).not.toBe(empreinteFichier(fichier));
  });

  it("remplace par leur jeton les seuls fichiers envoyés des champs suivis", () => {
    const entrees: [string, string][] = [
      ["titre", "Plan"],
      ["fichier", "envoye"],
      ["fichier", "en-echec"],
      ["autre", "envoye"],
    ];
    const resultat = substituerJetons(entrees, new Set(["fichier"]), (v) => (v === "envoye" ? "abc.def" : null));
    expect(resultat).toEqual([
      ["titre", "Plan"],
      ["fichier", "televersement:abc.def"],
      ["fichier", "en-echec"],
      ["autre", "envoye"],
    ]);
    expect(estJeton(resultat[1][1])).toBe(true);
    expect(estJeton(resultat[0][1])).toBe(false);
  });
});
