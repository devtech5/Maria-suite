import { describe, expect, it } from "vitest";

import { appliquerDecisions, presetRole, resoudreDroits, roleVoitAudit } from "@/lib/droits/catalogue";
import {
  CONTROLES,
  DOMAINES,
  ORGANISMES,
  POINTS,
  ajouterMois,
  cleJustification,
  comparerAudits,
  constater,
  controleDe,
  duPays,
  etatPoint,
  figer,
  numerosManquants,
  obligationsAbsentes,
  peutRepondreCorrection,
  pointDe,
  pointsApplicables,
  synthese,
  trierConstats,
  verifierCorrection,
} from "@/modules/audit-interne/regles";
import { MODELES_OBLIGATION } from "@/modules/comptabilite/programme-regles";

const SANS = new Map();
const cible = (cle: string, montant?: number) => ({ cle, libelle: cle, montant });

describe("le catalogue", () => {
  it("donne à chaque règle une clé unique, un organisme et un domaine connus", () => {
    const tout = [...CONTROLES, ...POINTS];
    expect(new Set(tout.map((r) => r.cle)).size).toBe(tout.length);
    for (const r of tout) {
      expect(ORGANISMES, r.cle).toHaveProperty(r.organisme);
      expect(DOMAINES, r.cle).toHaveProperty(r.domaine);
      expect(r.risque && r.remede, r.cle).toBeTruthy();
    }
  });
  it("garde les règles ivoiriennes en Côte d'Ivoire", () => {
    expect(duPays(CONTROLES, "CI")).toHaveLength(CONTROLES.length);
    expect(duPays(CONTROLES, "FR").map((c) => c.cle)).not.toContain("especes_plafond");
  });
  it("ne demande les délégués et le comité qu'au-dessus de l'effectif", () => {
    const cles = (n: number) => pointsApplicables("CI", n).map((p) => p.cle);
    expect(cles(10)).not.toContain("delegues");
    expect(cles(11)).toContain("delegues");
    expect(cles(50)).not.toContain("comite_sante");
    expect(cles(51)).toContain("comite_sante");
  });
});

describe("un constat", () => {
  it("n'appelle conforme que ce qu'il a examiné", () => {
    expect(constater("doublon", { examines: 3, cibles: [] }, SANS).etat).toBe("conforme");
    expect(constater("doublon", { examines: 0, cibles: [] }, SANS).etat).toBe("rien");
    expect(constater("doublon", null, SANS).etat).toBe("panne");
    expect(constater("fne_manquante", { examines: 3, cibles: [], impossible: "non reliée" }, SANS).etat).toBe("impossible");
  });
  it("retire une justification de la liste et du montant, pas du constat", () => {
    const c = constater("doublon", { examines: 2, cibles: [cible("a", 100), cible("b", 50)] }, new Map([[cleJustification("doublon", "a"), { motif: "Deux livraisons", par: "X" }]]));
    expect([c.etat, c.cibles.length, c.montant, c.justifiees[0].motif]).toEqual(["a_corriger", 1, 50, "Deux livraisons"]);
  });
  it("met le critique en tête, et ne compte pas « rien » ni une panne comme conformes", () => {
    const liste = [constater("compte_dormant", { examines: 1, cibles: [cible("x")] }, SANS), constater("doublon", { examines: 0, cibles: [] }, SANS), constater("ecart_caisse", null, SANS), constater("caisse_negative", { examines: 1, cibles: [cible("y")] }, SANS)];
    expect(trierConstats(liste).map((c) => c.cle)).toEqual(["caisse_negative", "compte_dormant", "ecart_caisse", "doublon"]);
    expect(synthese(liste, [{ cle: "patente", etat: "a_verifier", precision: null, verifieLe: null, par: null }])).toEqual({ critique: 1, important: 0, a_surveiller: 1, aVerifier: 1, conformes: 0, nonJuges: 1 });
  });
});

describe("un point à vérifier", () => {
  const p = pointDe("retenues")!;
  it("se redemande quand la réponse a vieilli", () => {
    expect(etatPoint(p, undefined, "2027-01-01")).toBe("a_verifier");
    expect(etatPoint(p, { reponse: "conforme", verifieLe: "2027-01-01" }, "2027-04-01")).toBe("conforme");
    expect(etatPoint(p, { reponse: "conforme", verifieLe: "2027-01-01" }, "2027-04-02")).toBe("a_verifier");
  });
  it("reste non conforme tant qu'on n'a pas répondu autre chose", () => {
    expect(etatPoint(p, { reponse: "non_conforme", verifieLe: "2025-01-01" }, "2027-04-02")).toBe("non_conforme");
  });
  it("compte les mois sans déborder", () => expect([ajouterMois("2027-01-31", 1), ajouterMois("2026-12-15", 3)]).toEqual(["2027-02-28", "2027-03-15"]));
});

describe("la numérotation et le calendrier", () => {
  it("trouvent les numéros absents, série par série", () => {
    expect(numerosManquants(["FAC-2027-00001", "FAC-2027-00004", "AVR-2027-00002", "sans numéro"])).toEqual(["FAC-2027-00002", "FAC-2027-00003", "AVR-2027-00001"]);
  });
  it("reconnaissent les modèles d'obligations proposés par le programme comptable", () => {
    expect(obligationsAbsentes(MODELES_OBLIGATION.map((m) => m.libelle))).toEqual([]);
    expect(obligationsAbsentes([])).toHaveLength(5);
  });
});

describe("une correction", () => {
  const c = { statut: "faite" as const, echeance: "2027-01-10", sujet: "doublon" };
  it("déclarée faite est relue par son contrôle", () => {
    expect(verifierCorrection(c, "a_corriger", "2027-01-05")).toBe("persiste");
    expect(verifierCorrection(c, "conforme", "2027-01-05")).toBe("resolue");
    expect(verifierCorrection(c, "panne", "2027-01-05")).toBe("declaree");
    expect(verifierCorrection({ ...c, sujet: null }, undefined, "2027-01-05")).toBe("declaree");
    expect(verifierCorrection({ ...c, statut: "a_faire" }, "a_corriger", "2027-01-11")).toBe("en_retard");
  });
  it("se clôt par son responsable, et se rouvre par qui tient l'audit", () => {
    expect(peutRepondreCorrection({ userId: "a", auditer: false }, "a", "faite")).toBe(true);
    expect(peutRepondreCorrection({ userId: "a", auditer: false }, "a", "abandonnee")).toBe(false);
    expect(peutRepondreCorrection({ userId: "b", auditer: false }, "a", "faite")).toBe(false);
    expect(peutRepondreCorrection({ userId: "b", auditer: true }, "a", "a_faire")).toBe(true);
  });
});

describe("deux audits arrêtés", () => {
  it("disent ce qui est réglé et ce qui est nouveau, sans prendre une panne pour un progrès", () => {
    const avec = (cles: readonly ["doublon" | "caisse_negative" | "stock_negatif", "ok" | "ko" | "panne"][]) => figer(cles.map(([cle, e]) => constater(cle, e === "panne" ? null : { examines: 1, cibles: e === "ko" ? [cible("x")] : [] }, SANS)), [], []);
    const avant = avec([["doublon", "ko"], ["caisse_negative", "ko"], ["stock_negatif", "ok"]]);
    const apres = avec([["doublon", "ok"], ["caisse_negative", "panne"], ["stock_negatif", "ko"]]);
    expect(comparerAudits(avant, apres)).toEqual({ resolus: [controleDe("doublon")!.titre], nouveaux: [controleDe("stock_negatif")!.titre] });
  });
});

describe("qui tient l'audit", () => {
  it("l'administrateur et la PDG, ni le gérant ni l'associé", () => {
    for (const cle of ["proprietaire", "responsable_informatique", "responsable_informatique-modifie", "pdg"]) expect(roleVoitAudit(cle), cle).toBe(true);
    for (const cle of ["associe", "gerant", "comptable", "assistante-de-la-pdg", null]) expect(roleVoitAudit(cle), String(cle)).toBe(false);
    for (const cle of ["gerant", "associe", "comptable"]) expect(presetRole(cle)?.droits, cle).not.toContain("audit.consulter");
    expect(resoudreDroits({ cleRole: "comptable-modifie", estProprietaire: false, accords: ["audit.consulter"] }).has("audit.consulter")).toBe(false);
  });
  it("et qui la PDG choisit, sans toucher au bilan", () => {
    const ouvert = appliquerDecisions(new Set(["bilan.consulter"]), { audit: true }, new Set());
    expect([...ouvert].sort()).toEqual(["audit.consulter", "bilan.consulter"]);
    expect(appliquerDecisions(ouvert, { audit: false }, new Set()).has("audit.consulter")).toBe(false);
    expect(appliquerDecisions(new Set(), { audit: true }, new Set(["audit"])).size).toBe(0);
  });
});
