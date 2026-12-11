import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  enMo,
  refusTailleEnvoi,
  refusTailleFichier,
  refusTailleFichiers,
  TAILLE_MAX_ENVOI,
  TAILLE_MAX_FICHIER,
  TAILLE_MAX_FICHIER_DOSSIER,
  TAILLE_MAX_PIECES_COURRIEL,
  TAILLE_MAX_TELEVERSEMENT,
} from "@/lib/taille-fichiers";

import config from "../next.config";

const MO = 1024 * 1024;

/** « 101mb » comme le lit Next (paquet `bytes` : 1 mb = 1 048 576 octets). */
function octetsNext(valeur: string | number | undefined): number {
  if (typeof valeur === "number") return valeur;
  const m = /^(\d+)\s*(b|kb|mb|gb)$/i.exec(valeur ?? "");
  if (!m) throw new Error(`Taille illisible : ${valeur}`);
  const unite = { b: 1, kb: 1024, mb: MO, gb: 1024 * MO }[m[2].toLowerCase() as "b" | "kb" | "mb" | "gb"];
  return Number(m[1]) * unite;
}

describe("plafond par fichier soumis", () => {
  it("vaut 15 Mo, bornes comprises", () => {
    expect(TAILLE_MAX_FICHIER).toBe(15 * MO);
    expect(refusTailleFichier("plan.pdf", 15 * MO)).toBeNull();
    expect(refusTailleFichier("plan.pdf", 15 * MO + 1)).toBe("« plan.pdf » pèse 15,1 Mo : 15 Mo au plus par fichier.");
    expect(refusTailleFichier("film.mp4", 46.9 * MO)).toBe("« film.mp4 » pèse 46,9 Mo : 15 Mo au plus par fichier.");
  });

  it("monte à 25 Mo pour un dépôt dans un dossier partagé, et l'envoi préalable suit", () => {
    expect(TAILLE_MAX_FICHIER_DOSSIER).toBe(25 * MO);
    expect(refusTailleFichier("plaquette.pdf", 25 * MO, TAILLE_MAX_FICHIER_DOSSIER)).toBeNull();
    expect(refusTailleFichier("plaquette.pdf", 25 * MO + 1, TAILLE_MAX_FICHIER_DOSSIER)).toBe(
      "« plaquette.pdf » pèse 25,1 Mo : 25 Mo au plus par fichier.",
    );
    // Hors dossier, 20 Mo reste refusé.
    expect(refusTailleFichiers([{ name: "plaquette.pdf", size: 20 * MO }])).toMatch(/15 Mo au plus par fichier/);
    expect(refusTailleFichiers([{ name: "plaquette.pdf", size: 20 * MO }], TAILLE_MAX_FICHIER_DOSSIER)).toBeNull();
    // L'envoi préalable accepte le plus grand des plafonds ; chaque action applique le sien.
    expect(TAILLE_MAX_TELEVERSEMENT).toBe(TAILLE_MAX_FICHIER_DOSSIER);
    // Quatre fichiers de 25 Mo tiennent dans un envoi.
    expect(4 * TAILLE_MAX_FICHIER_DOSSIER).toBeLessThanOrEqual(TAILLE_MAX_ENVOI);
  });

  it("juge chaque fichier, pas la somme : six fichiers de 7,8 Mo passent ensemble", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ nom: `scan-${i}.pdf`, taille: Math.round(7.8 * MO) }));
    expect(refusTailleEnvoi(six)).toBeNull();
  });

  it("refuse le premier fichier trop lourd d'un envoi, en le nommant", () => {
    expect(refusTailleFichiers([{ name: "a.pdf", size: MO }, { name: "b.pdf", size: 16 * MO }])).toMatch(/^« b\.pdf » pèse 16 Mo/);
  });

  it("borne l'envoi entier sous le plafond des requêtes", () => {
    const sept = Array.from({ length: 7 }, (_, i) => ({ nom: `${i}.pdf`, taille: TAILLE_MAX_FICHIER }));
    expect(refusTailleEnvoi(sept)).toBe("Envoi trop lourd : 105 Mo pour 100 Mo au plus. Envoyez en plusieurs fois.");
    expect(refusTailleEnvoi(sept.slice(0, 6))).toBeNull();
  });

  it("garde un e-mail sous ce que les serveurs de messagerie acceptent une fois encodé", () => {
    // Base64 : 4 octets pour 3. La plupart des serveurs refusent au-delà de 25 Mo.
    expect(Math.ceil((TAILLE_MAX_PIECES_COURRIEL * 4) / 3)).toBeLessThan(25 * MO);
  });

  it("affiche les tailles arrondies au dixième supérieur", () => {
    expect(enMo(15 * MO)).toBe("15 Mo");
    expect(enMo(15 * MO + 1)).toBe("15,1 Mo");
    expect(enMo(105 * MO)).toBe("105 Mo");
  });
});

describe("plafonds des requêtes", () => {
  // Au-dessus du plus gros envoi admis, avec la place de l'enveloppe multipart.
  const minimum = TAILLE_MAX_ENVOI + 512 * 1024;

  it("laissent passer un envoi complet dans une action serveur et dans le proxy", () => {
    expect(octetsNext(config.experimental?.serverActions?.bodySizeLimit)).toBeGreaterThanOrEqual(minimum);
    // Au-delà de ce plafond, le proxy tronque le corps sans erreur.
    expect(octetsNext(config.experimental?.proxyClientMaxBodySize)).toBeGreaterThanOrEqual(minimum);
  });

  it("laissent passer un envoi complet par Caddy, en MiB (Caddy compte MB en puissances de 1000)", () => {
    const caddy = readFileSync("deploiement/Caddyfile", "utf8");
    const m = /max_size\s+(\d+)MiB/.exec(caddy);
    expect(m).not.toBeNull();
    expect(Number(m![1]) * MO).toBeGreaterThanOrEqual(octetsNext(config.experimental?.serverActions?.bodySizeLimit));
  });
});
