import { describe, expect, it } from "vitest";

import {
  completerTravaux,
  ecartLot,
  estJpeg,
  lireVisite,
  manques,
  mesureLisible,
  numerosPhotos,
  part,
  peutLireVisite,
  peutModifierVisite,
  peutSupprimerVisite,
  photosDuConstat,
  suivrePieces,
  visiteVide,
  type Constat,
  type DonneesVisite,
} from "@/modules/projets/visites-regles";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const constat = (n: number, v: Partial<Constat> = {}): Constat => ({ id: id(n), corps: "Gros œuvre", ouvrage: `Ouvrage ${n}`, etat: "conforme", note: "", mesures: [], ...v });
const JOUR = "2027-01-12";

const complet = (): DonneesVisite => ({
  ...visiteVide(JOUR, "complet"),
  site: "Résidence Les Palmiers",
  presents: [{ nom: "Awa K.", fonction: "Technicienne" }],
  constats: [constat(1), constat(2)],
  photos: [
    { id: id(11), constatId: id(2), legende: "" },
    { id: id(12), constatId: id(1), legende: "" },
    { id: id(13), constatId: null, legende: "Vue d'ensemble" },
    { id: id(14), constatId: id(1), legende: "" },
  ],
  avis: "sous_reserve",
  conclusion: "Travaux bien engagés.",
});

describe("photos", () => {
  it("se numérotent : vue d'ensemble, puis l'ordre des constats", () => {
    const n = numerosPhotos(complet());
    expect([13, 12, 14, 11].map((x) => n.get(id(x)))).toEqual([1, 2, 3, 4]);
    expect(photosDuConstat(complet(), id(1))).toBe("2, 3");
  });

  it("se renumérotent quand on en retire une", () => {
    const d = complet();
    d.photos = d.photos.filter((p) => p.id !== id(13));
    expect(photosDuConstat(d, id(1))).toBe("1, 2");
  });

  it("le JPEG se reconnaît à son contenu", () => {
    expect(estJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(estJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });
});

describe("travaux à faire", () => {
  let suite = 100;
  const neuf = () => id(suite++);

  it("un constat à reprendre donne une ligne, une seule fois", () => {
    const d = { constats: [constat(1, { etat: "a_reprendre" }), constat(2)], travaux: [] };
    const une = completerTravaux(d, neuf);
    expect(une.map((t) => [t.constatId, t.libelle])).toEqual([[id(1), "Reprendre : Ouvrage 1"]]);
    expect(completerTravaux({ ...d, travaux: une }, neuf)).toEqual(une);
  });

  it("garde le texte de l'auteur et les lignes à la main, retire ce qui n'est plus à reprendre", () => {
    const main = { id: id(50), constatId: null, libelle: "Appeler le géomètre", priorite: "urgent" as const, par: "", echeance: "" };
    const ecrit = { id: id(51), constatId: id(1), libelle: "Refaire trois poteaux", priorite: "urgent" as const, par: "Entreprise", echeance: "" };
    expect(completerTravaux({ constats: [constat(1, { etat: "a_reprendre" })], travaux: [main, ecrit] }, neuf)).toEqual([main, ecrit]);
    expect(completerTravaux({ constats: [constat(1)], travaux: [main, ecrit] }, neuf)).toEqual([main]);
  });
});

describe("chiffres", () => {
  it("part et écart au total", () => {
    expect(part(8, 40)).toBe(20);
    expect(part(8, 0)).toBeNull();
    const stades = [{ libelle: "Fondation", nombre: 4 }, { libelle: "Murs", nombre: 8 }];
    expect(ecartLot({ total: 40, stades })).toBe(28);
    expect(ecartLot({ total: 10, stades })).toBe(-2);
  });

  it("une mesure est un nombre", () => {
    const m = (valeur: string) => mesureLisible({ libelle: "Profondeur", valeur, unite: "m" });
    expect([m("0,55"), m("12"), m("1.250")]).toEqual([true, true, true]);
    expect([m(""), m("55 cm"), m("-1")]).toEqual([false, false, false]);
  });
});

describe("lireVisite", () => {
  it("rend un rapport tel qu'il a été saisi", () => {
    expect(lireVisite(JSON.parse(JSON.stringify(complet())))).toEqual(complet());
  });

  it("refuse ce qui n'est pas un rapport", () => {
    for (const v of [null, "x", {}, { ...complet(), modele: "autre" }, { ...complet(), jour: "2027-02-30" }]) expect(lireVisite(v)).toBeNull();
  });

  it("écarte ce qui est mal formé", () => {
    const d = lireVisite({ ...complet(), objet: "??", constats: [{ id: "pas-un-id" }, constat(1)], position: { latitudeMicro: 95_000_000, longitudeMicro: 0 }, projetId: "x", avis: "parfait" })!;
    expect(d.objet).toBe("autre");
    expect(d.constats).toHaveLength(1);
    expect(d.position).toBeNull();
    expect(d.projetId).toBeNull();
    expect(d.avis).toBeNull();
    // Le constat 2 n'existe plus : sa photo devient une vue d'ensemble.
    expect(d.photos.find((p) => p.id === id(11))?.constatId).toBeNull();
  });

  it("garde une position sur l'équateur ou le méridien", () => {
    expect(lireVisite({ ...complet(), position: { latitudeMicro: 0, longitudeMicro: -4_000_000, precisionM: 8 } })!.position?.latitudeMicro).toBe(0);
  });
});

describe("manques", () => {
  it("rien ne manque à un rapport complet", () => {
    expect(manques(complet(), JOUR)).toEqual([]);
  });

  it("un rapport vide dit tout ce qu'il attend", () => {
    expect(manques(visiteVide(JOUR), JOUR)).toHaveLength(6);
    expect(manques({ ...complet(), jour: "2027-01-13" }, JOUR)).toEqual(["La date de la visite est à venir."]);
  });
});

describe("droits", () => {
  const auteur = { userId: "a", relecteur: false };
  const chef = { userId: "c", relecteur: true };
  const v = (statut: "brouillon" | "transmis" | "a_corriger" | "valide") => ({ statut, redigeParUserId: "a" });

  it("l'auteur tient son rapport, le relecteur le corrige pendant la relecture", () => {
    expect((["brouillon", "transmis", "a_corriger", "valide"] as const).map((s) => [peutModifierVisite(auteur, v(s)), peutModifierVisite(chef, v(s))])).toEqual([
      [true, false],
      [false, true],
      [true, false],
      [false, false],
    ]);
  });

  it("un brouillon reste à son auteur", () => {
    expect(peutLireVisite(chef, v("brouillon"))).toBe(false);
    expect(peutLireVisite(chef, v("transmis"))).toBe(true);
    expect(peutSupprimerVisite(auteur, v("brouillon"))).toBe(true);
    expect(peutSupprimerVisite(auteur, v("a_corriger"))).toBe(false);
  });
});

it("une pièce reçue le reste après une correction", () => {
  const avant = [{ nom: "ACD", demandeeLe: "2027-01-01", recueLe: "2027-01-05" }, { nom: "DQE", demandeeLe: "2027-01-01", recueLe: null }];
  expect(suivrePieces(["ACD", "Permis"], avant, JOUR)).toEqual([avant[0], { nom: "Permis", demandeeLe: JOUR, recueLe: null }]);
});
