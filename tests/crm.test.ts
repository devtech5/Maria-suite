import { describe, expect, it } from "vitest";

import {
  bilanPipeline,
  devisARelancer,
  entonnoirAffaires,
  entonnoirProspection,
  formatNumeroAffaire,
  normaliserEtiquettes,
  passageEtapePermis,
  pondere,
  previsionParMois,
  probabiliteApres,
  sansContact,
  suiviEnRetard,
  tauxEntier,
  type AffaireBilan,
} from "@/modules/crm/regles";
import { GROUPES_MODULES } from "@/lib/navigation";

const affaire = (etape: AffaireBilan["etape"], montant: number, probabilite: number, dateCloturePrevue: string | null = null, closeLe: string | null = null): AffaireBilan => ({
  etape,
  montant,
  probabilite,
  dateCloturePrevue,
  closeLe,
});

describe("affaires", () => {
  it("numérote AFF-AAAA-NNNNN", () => {
    expect(formatNumeroAffaire(2026)).toMatchObject({ cle: "affaire", prefix: "AFF-2026-", padding: 5 });
  });

  it("pondère en francs entiers", () => {
    expect(pondere(2_000_000, 75)).toBe(1_500_000);
    expect(pondere(333, 50)).toBe(167);
    expect(Number.isInteger(pondere(1_234_567, 33))).toBe(true);
  });

  it("une gagnée est close, une perdue se rouvre en cours", () => {
    expect(passageEtapePermis("decouverte", "negociation")).toBe(true);
    expect(passageEtapePermis("negociation", "perdue")).toBe(true);
    expect(passageEtapePermis("gagnee", "negociation")).toBe(false);
    expect(passageEtapePermis("gagnee", "perdue")).toBe(false);
    expect(passageEtapePermis("perdue", "proposition")).toBe(true);
    expect(passageEtapePermis("perdue", "gagnee")).toBe(false);
  });

  it("la probabilité suit l'étape sans baisser celle qu'on a relevée", () => {
    expect(probabiliteApres("proposition", 20)).toBe(50);
    expect(probabiliteApres("proposition", 60)).toBe(60);
    expect(probabiliteApres("gagnee", 60)).toBe(100);
    expect(probabiliteApres("perdue", 60)).toBe(0);
  });

  it("résume le pipeline : en cours, pondéré, gagné dans l'année, réussite, retards", () => {
    const b = bilanPipeline(
      [
        affaire("decouverte", 1_000_000, 20, "2026-12-01"),
        affaire("negociation", 2_000_000, 75, "2027-01-15"),
        affaire("gagnee", 500_000, 100, null, "2026-11-02"),
        affaire("gagnee", 900_000, 100, null, "2025-06-30"),
        affaire("perdue", 700_000, 0, null, "2026-10-01"),
      ],
      "2026-12-14",
    );
    expect(b.ouvert).toEqual({ nombre: 2, montant: 3_000_000, pondere: 1_700_000 });
    expect(b.gagneAnnee).toEqual({ nombre: 1, montant: 500_000, pondere: 500_000 });
    expect(b.tauxReussite).toBe(66);
    expect(b.enRetard).toBe(1);
    expect(b.parEtape.gagnee.nombre).toBe(2);
  });

  it("sans affaire close, pas de taux de réussite", () => {
    expect(bilanPipeline([affaire("proposition", 10, 50)], "2026-12-14").tauxReussite).toBeNull();
  });

  it("range la prévision par mois, retards et sans date à part", () => {
    const p = previsionParMois(
      [
        affaire("proposition", 1_000_000, 50, "2027-02-10"),
        affaire("negociation", 2_000_000, 75, "2027-01-20"),
        affaire("negociation", 400_000, 75, "2027-01-31"),
        affaire("decouverte", 300_000, 20, "2026-11-30"),
        affaire("decouverte", 100_000, 20),
        affaire("gagnee", 9_000_000, 100, "2027-01-05"),
      ],
      "2026-12-14",
    );
    expect(p.map((m) => m.mois)).toEqual(["retard", "2027-01", "2027-02", "sans_date"]);
    expect(p[1]).toEqual({ mois: "2027-01", nombre: 2, montant: 2_400_000, pondere: 1_800_000 });
  });
});

describe("entonnoirs", () => {
  it("prospection : prospects, contactés, intéressés, devenus clients", () => {
    const e = entonnoirProspection(["a_contacter", "en_discussion", "interesse", "converti", "perdu", "converti"]);
    expect(e.map((x) => x.nombre)).toEqual([6, 5, 3, 2]);
    expect(e.map((x) => x.taux)).toEqual([null, 83, 60, 66]);
  });

  it("affaires : une affaire compte à son étape et à celles d'avant", () => {
    const e = entonnoirAffaires(["decouverte", "proposition", "negociation", "gagnee", "perdue"]);
    expect(e.map((x) => x.nombre)).toEqual([5, 3, 2, 1]);
  });

  it("taux entier, nul sur base vide", () => {
    expect(tauxEntier(2, 3)).toBe(66);
    expect(tauxEntier(1, 0)).toBeNull();
  });
});

describe("échanges et étiquettes", () => {
  it("signale un client sans contact depuis 60 jours, ou jamais contacté", () => {
    expect(sansContact(null, "2026-12-14")).toBe(true);
    expect(sansContact("2026-10-15", "2026-12-14")).toBe(true);
    expect(sansContact("2026-10-16", "2026-12-14")).toBe(false);
  });

  it("un suivi planifié est en retard une fois son jour passé", () => {
    expect(suiviEnRetard({ statut: "prevue", dateEchange: "2026-12-13" }, "2026-12-14")).toBe(true);
    expect(suiviEnRetard({ statut: "prevue", dateEchange: "2026-12-14" }, "2026-12-14")).toBe(false);
    expect(suiviEnRetard({ statut: "realisee", dateEchange: "2026-12-01" }, "2026-12-14")).toBe(false);
  });

  it("normalise les étiquettes : espaces, doublons sans accents ni majuscules, plafond", () => {
    expect(normaliserEtiquettes(" VIP ,  Mutuelle   santé; vip\nPlateau,, Mutuelle Santé ")).toEqual(["VIP", "Mutuelle santé", "Plateau"]);
    expect(normaliserEtiquettes(["Éducation", "education"])).toEqual(["Éducation"]);
    expect(normaliserEtiquettes(Array.from({ length: 15 }, (_, i) => `e${i}`))).toHaveLength(10);
    expect(normaliserEtiquettes("x".repeat(50))[0]).toHaveLength(30);
  });
});

describe("relance des devis", () => {
  const devis = { nature: "devis", statut: "emise", datePiece: "2026-12-01", derniereRelance: null };
  it("un devis envoyé sans réponse depuis 5 jours ouvrés est à relancer", () => {
    expect(devisARelancer(devis, "2026-12-08")).toBe(true);
    expect(devisARelancer(devis, "2026-12-07")).toBe(false);
  });
  it("pas s'il vient d'être relancé, ni accepté, ni s'il s'agit d'une facture", () => {
    expect(devisARelancer({ ...devis, derniereRelance: "2026-12-08" }, "2026-12-14")).toBe(false);
    expect(devisARelancer({ ...devis, derniereRelance: "2026-12-07" }, "2026-12-14")).toBe(true);
    expect(devisARelancer({ ...devis, statut: "acceptee" }, "2026-12-14")).toBe(false);
    expect(devisARelancer({ ...devis, nature: "facture" }, "2026-12-14")).toBe(false);
  });
});

describe("menu", () => {
  it("les affaires sont une entrée du domaine Commerce, au droit de la prospection", () => {
    const commerce = GROUPES_MODULES.find((g) => g.cle === "commerce");
    expect(commerce?.modules.find((m) => m.href === "/commercial/affaires")?.droit).toBe("commercial.prospection.planifier");
  });
});
