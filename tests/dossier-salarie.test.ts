import { describe, expect, it } from "vitest";

import { categoriesPermis, documentEnAttente, etatsPieces, photoValide, piecesManquantes, suiviDocuments, type PieceDatee } from "@/modules/personnes/pieces";

const piece = (id: string, nature: PieceDatee["nature"], delivreeLe: string | null, expireLe: string | null, cree = "2026-01-01"): PieceDatee => ({
  id,
  nature,
  delivreeLe,
  expireLe,
  creeLe: new Date(`${cree}T10:00:00Z`),
});

describe("état des pièces d'un collaborateur", () => {
  const aujourdhui = "2026-10-06";

  it("expirée, bientôt expirée, valide, sans échéance", () => {
    const etats = etatsPieces(
      [
        piece("a", "permis", "2016-01-01", "2026-10-01"),
        piece("b", "cmu", "2024-01-01", "2026-11-05"),
        piece("c", "passeport", "2024-01-01", "2029-01-01"),
        piece("d", "rib", null, null),
      ],
      aujourdhui,
    );
    expect(etats.get("a")).toEqual({ etat: "expiree", jours: -5 });
    expect(etats.get("b")).toEqual({ etat: "expire_bientot", jours: 30 });
    expect(etats.get("c")?.etat).toBe("valide");
    expect(etats.get("d")).toEqual({ etat: "sans_echeance", jours: null });
  });

  it("une CNI renouvelée efface l'alerte de l'ancienne", () => {
    const etats = etatsPieces(
      [piece("vieille", "cni", "2015-03-01", "2025-03-01"), piece("neuve", "cni", "2025-02-20", "2035-02-20")],
      aujourdhui,
    );
    expect(etats.get("vieille")?.etat).toBe("remplacee");
    expect(etats.get("neuve")?.etat).toBe("valide");
  });

  it("sans date de délivrance, la plus récemment enregistrée l'emporte", () => {
    const etats = etatsPieces(
      [piece("x", "rib", null, null, "2026-01-01"), piece("y", "rib", null, null, "2026-05-01")],
      aujourdhui,
    );
    expect(etats.get("x")?.etat).toBe("remplacee");
    expect(etats.get("y")?.etat).toBe("sans_echeance");
  });

  it("les diplômes et assurances s'accumulent sans se remplacer", () => {
    const etats = etatsPieces(
      [
        piece("bts", "diplome", "2018-07-01", null),
        piece("licence", "diplome", "2020-07-01", null),
        piece("sante", "assurance", "2026-01-01", "2026-12-31"),
        piece("accident", "assurance", "2026-02-01", "2026-10-20"),
      ],
      aujourdhui,
    );
    expect(etats.get("bts")?.etat).toBe("sans_echeance");
    expect(etats.get("licence")?.etat).toBe("sans_echeance");
    expect(etats.get("sante")?.etat).toBe("valide");
    expect(etats.get("accident")?.etat).toBe("expire_bientot");
  });
});

describe("dossier minimal", () => {
  it("la CNI ou le passeport suffit comme pièce d'identité", () => {
    expect(piecesManquantes(new Set(["passeport", "cmu", "rib", "cv"]), true)).toEqual([]);
    expect(piecesManquantes(new Set(["cni", "cmu", "rib", "cv"]), true)).toEqual([]);
  });

  it("dit ce qui manque, photo comprise", () => {
    expect(piecesManquantes(new Set(["cv"]), false)).toEqual([
      "pièce d'identité (CNI, passeport, carte consulaire ou permis)",
      "carte CMU",
      "RIB",
      "photo",
    ]);
  });
});

describe("photo d'identité", () => {
  it("n'accepte qu'une image en data URL sous la borne de la base", () => {
    expect(photoValide("data:image/jpeg;base64,AAAA")).toBe(true);
    expect(photoValide("data:text/html;base64,AAAA")).toBe(false);
    expect(photoValide("https://exemple.test/photo.jpg")).toBe(false);
    expect(photoValide(`data:image/jpeg;base64,${"A".repeat(140_000)}`)).toBe(false);
  });
});

describe("pièce d'identité à l'embauche", () => {
  it("accepte la carte consulaire et le permis comme pièce d'identité", () => {
    expect(piecesManquantes(new Set(["carte_consulaire", "cmu", "rib", "cv"]), true)).toEqual([]);
    expect(piecesManquantes(new Set(["permis", "cmu", "rib", "cv"]), true)).toEqual([]);
  });

  it("écrit les catégories du permis dans l'ordre du permis, sans inconnue", () => {
    expect(categoriesPermis(["C", "B"])).toBe("B, C");
    expect(categoriesPermis(["Z", "A"])).toBe("A");
    expect(categoriesPermis([])).toBeNull();
  });
});

describe("documents administratifs", () => {
  const AUJOURDHUI = "2026-12-01";

  it("dit pour chaque document : à fournir, fourni, à renouveler, périmé, sans péremption saisie", () => {
    const suivi = suiviDocuments(
      [
        piece("c1", "casier_judiciaire", "2026-06-01", "2026-09-01"),
        piece("r1", "certificat_residence", "2026-11-20", "2026-12-20"),
        piece("x1", "extrait_naissance", "2026-10-01", null),
        piece("cni", "cni", "2025-01-01", "2030-01-01"),
      ],
      AUJOURDHUI,
    );
    expect(suivi.map((d) => [d.nature, d.etat])).toEqual([
      ["casier_judiciaire", "perime"],
      ["certificat_residence", "a_renouveler"],
      ["extrait_naissance", "sans_peremption"],
      ["cmu", "a_fournir"],
    ]);
    expect(suivi[1]).toMatchObject({ emisLe: "2026-11-20", perimeLe: "2026-12-20", jours: 19 });
    expect(suivi.filter((d) => documentEnAttente(d.etat)).map((d) => d.nature)).toEqual(["casier_judiciaire", "certificat_residence", "cmu"]);
  });

  it("retient le document le plus récent : un casier renouvelé efface le périmé", () => {
    const [casier] = suiviDocuments([piece("ancien", "casier_judiciaire", "2026-01-01", "2026-04-01"), piece("neuf", "casier_judiciaire", "2026-11-15", "2027-02-15")], AUJOURDHUI);
    expect(casier).toMatchObject({ etat: "fourni", pieceId: "neuf" });
  });
});
