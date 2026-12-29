import { describe, expect, it } from "vitest";

import {
  aInviter,
  boiteTrace,
  calerZone,
  ECHELLE,
  initiales,
  paraphesPartout,
  rectangleZone,
  refusEnvoi,
  repereAffiche,
  statutDeduit,
  verifierSaisie,
  type EtapeSignataire,
  type Zone,
} from "@/modules/documents/signatures/regles";

const TRACE = "M100 300 L150 250 L200 220 L260 240 L300 300 L340 260 L380 200 M420 310 L470 280 L520 260";
const jour = new Date("2026-12-29T09:00:00Z");
const etape = (id: string, ordre: number, plus: Partial<EtapeSignataire> = {}): EtapeSignataire => ({ id, ordre, inviteLe: null, signeLe: null, refuseLe: null, ...plus });
const zone = (plus: Partial<Zone> = {}): Zone => ({ id: "z", signataireId: "a", type: "signature", page: 1, x: 1000, y: 8000, largeur: 3000, hauteur: 1000, ...plus });

describe("à qui le tour", () => {
  it("n'invite que le premier quand on signe l'un après l'autre, puis le suivant", () => {
    const equipe = [etape("b", 1), etape("a", 0)];
    expect(aInviter("sequentiel", equipe)).toEqual(["a"]);
    // Déjà invité : on n'invite ni lui une seconde fois, ni le suivant avant l'heure.
    expect(aInviter("sequentiel", [etape("a", 0, { inviteLe: jour }), etape("b", 1)])).toEqual([]);
    expect(aInviter("sequentiel", [etape("a", 0, { inviteLe: jour, signeLe: jour }), etape("b", 1)])).toEqual(["b"]);
  });
  it("invite tout le monde quand on signe ensemble, et plus personne après un refus", () => {
    expect(aInviter("parallele", [etape("a", 0), etape("b", 1)])).toEqual(["a", "b"]);
    expect(aInviter("parallele", [etape("a", 0, { refuseLe: jour }), etape("b", 1)])).toEqual([]);
  });
  it("déduit le statut des signataires", () => {
    const signe = etape("a", 0, { signeLe: jour });
    expect(statutDeduit([etape("a", 0)])).toBe("envoyee");
    expect(statutDeduit([signe, etape("b", 1)])).toBe("partielle");
    expect(statutDeduit([signe])).toBe("signee");
    expect(statutDeduit([signe, etape("b", 1, { refuseLe: jour })])).toBe("refusee");
  });
});

describe("zones sur la page", () => {
  it("se calent dans la page, en entiers", () => {
    expect(calerZone(zone({ x: 9500.4, y: -20 }))).toMatchObject({ x: 7000, y: 0 });
  });
  it("posent un paraphe par signataire et par page, sans se recouvrir ni déborder", () => {
    let n = 0;
    const equipe = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const zones = paraphesPartout(equipe, 2, () => String(n++));
    expect(zones).toHaveLength(24);
    const page1 = zones.filter((z) => z.page === 1);
    for (const z of page1) {
      expect(z.x >= 0 && z.y >= 0 && z.x + z.largeur <= ECHELLE && z.y + z.hauteur <= ECHELLE).toBe(true);
      for (const w of page1) {
        if (w === z) continue;
        const separes = z.x + z.largeur <= w.x || w.x + w.largeur <= z.x || z.y + z.hauteur <= w.y || w.y + w.hauteur <= z.y;
        expect(separes).toBe(true);
      }
    }
  });

  // Coin haut gauche de la page AFFICHÉE, dans le repère du PDF, pour chaque rotation.
  it.each([
    [0, [10, 320]],
    [90, [10, 20]],
    [180, [210, 20]],
    [270, [210, 320]],
  ])("suivent une page tournée de %i degrés", (rotation, attendu) => {
    const { largeur, hauteur, matrice: [a, b, c, d, e, f] } = repereAffiche({ x: 10, y: 20, largeur: 200, hauteur: 300, rotation });
    expect([largeur, hauteur]).toEqual(rotation % 180 === 0 ? [200, 300] : [300, 200]);
    const r = rectangleZone(zone({ x: 0, y: 0, largeur: 1000, hauteur: 1000 }), { largeur, hauteur });
    const haut = r.y + r.hauteur;
    expect([a * r.x + c * haut + e, b * r.x + d * haut + f]).toEqual(attendu);
  });

  it("mesure ce que le tracé occupe", () => {
    expect(boiteTrace("M100 300 L150 250 L90 400")).toEqual({ x: 90, y: 250, largeur: 60, hauteur: 150 });
  });
});

describe("ce qu'on accepte", () => {
  const zones = [zone(), zone({ id: "p", type: "paraphe" }), zone({ id: "m", type: "mention" })];
  it("exige chaque zone du signataire, et ne garde rien d'autre", () => {
    const saisie = { mode: "dessinee" as const, signature: TRACE, paraphe: TRACE, mentions: { m: "  Lu et   approuvé ", autre: "intrus" } };
    expect(verifierSaisie(saisie, zones)).toEqual({ ok: true, valeur: { ...saisie, mentions: { m: "Lu et approuvé" } } });
    expect(verifierSaisie({ ...saisie, paraphe: null }, zones).ok).toBe(false);
    expect(verifierSaisie({ ...saisie, mentions: {} }, zones).ok).toBe(false);
    // Paraphe envoyé sans zone qui le demande : ignoré.
    expect(verifierSaisie(saisie, [zone()])).toMatchObject({ ok: true, valeur: { paraphe: null, mentions: {} } });
  });
  it("refuse un tracé forgé et un nom tapé qui n'en est pas un", () => {
    const saisie = { mode: "dessinee" as const, signature: 'M1 1" onload="x', paraphe: null, mentions: {} };
    expect(verifierSaisie(saisie, [zone()]).ok).toBe(false);
    expect(verifierSaisie({ ...saisie, mode: "tapee", signature: "<b>" }, [zone()]).ok).toBe(false);
    expect(verifierSaisie({ ...saisie, mode: "tapee", signature: "Awa N'Guessan-Koné" }, [zone()]).ok).toBe(true);
  });
  it("retient l'envoi tant qu'un signataire n'a pas de zone", () => {
    const s = { id: "a", nom: "Awa Koné", fonction: null, userId: null, email: null, telephone: null };
    const demain = new Date(Date.now() + 86_400_000);
    expect(refusEnvoi([s], [zone()], demain)).toBeNull();
    expect(refusEnvoi([s, { ...s, id: "b", nom: "Yao" }], [zone()], demain)).toMatch(/Yao/);
    expect(refusEnvoi([s], [zone()], new Date(0))).toMatch(/date limite/);
    expect(refusEnvoi([], [], demain)).toMatch(/au moins un/);
  });
  it("tire les initiales d'un nom", () => expect(initiales("Awa Marie Koné")).toBe("AMK"));
});
