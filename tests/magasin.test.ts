import { describe, expect, it } from "vitest";

import { DROITS_DE_TOUS, resoudreDroits } from "@/lib/droits/catalogue";
import { ACCES_MAGASIN, etatStock, naturesDe, normaliserLignes, peutAnnuler, peutDecider, pretEnRetard, refusArticle, refusQuantites, resteDehors, voitSite } from "@/modules/magasin/regles";

const site = { responsables: ["chef"], magasiniers: [{ userId: "mag", nom: "Magasinier" }] };
const qui = (userId: string, superviser = false) => ({ userId, superviser });
const bon = { nature: "chantier" as const, statut: "a_accepter" as const, etabliParUserId: "mag" };
const ID = "00000000-0000-4000-8000-000000000001";

describe("qui fait quoi au magasin", () => {
  it("n'ouvre un site qu'à ceux qui le tiennent, le conduisent ou supervisent", () => {
    expect(["mag", "chef", "autre"].map((u) => voitSite(qui(u), site))).toEqual([true, true, false]);
    expect(voitSite(qui("autre", true), site)).toBe(true);
  });

  it("ne laisse personne accepter son propre bon, pas même la supervision", () => {
    expect(peutDecider(qui("mag"), site, bon)).toBe(false);
    expect(peutDecider(qui("chef"), site, bon)).toBe(true);
    expect(peutDecider(qui("chef"), site, { ...bon, etabliParUserId: "chef" })).toBe(false);
    expect(peutDecider(qui("dir", true), site, { ...bon, etabliParUserId: "dir" })).toBe(false);
    expect(peutDecider(qui("chef"), site, { ...bon, statut: "accepte" })).toBe(false);
  });

  it("laisse le magasinier recevoir l'arrivée d'un autre site", () => {
    expect(peutDecider(qui("mag"), site, { ...bon, nature: "transfert_recu", etabliParUserId: "autre" })).toBe(true);
    expect(peutDecider(qui("mag"), site, { ...bon, etabliParUserId: "autre" })).toBe(false);
  });

  it("réserve l'annulation d'un bon accepté à qui conduit le chantier", () => {
    expect(peutAnnuler(qui("mag"), site, bon)).toBe(true);
    expect(peutAnnuler(qui("mag"), site, { ...bon, statut: "accepte" })).toBe(false);
    expect(peutAnnuler(qui("chef"), site, { ...bon, statut: "accepte" })).toBe(true);
    expect(peutAnnuler(qui("chef"), site, { ...bon, nature: "transfert_recu" })).toBe(false);
  });

  it("donne au rôle Magasinier le module sans l'argent ni les mouvements directs", () => {
    const droits = resoudreDroits({ cleRole: "magasinier", estProprietaire: false });
    expect(DROITS_DE_TOUS).toContain("magasin.utiliser");
    expect(droits.has("magasin.tenir")).toBe(true);
    expect(droits.has("magasin.superviser")).toBe(false);
    expect([...droits].filter((d) => /^(stock|achats|comptabilite)\./.test(d))).toEqual([]);
    expect(ACCES_MAGASIN.find((l) => l.geste.startsWith("Voir les prix"))?.magasinier).toBe("Non");
  });
});

describe("lignes d'un bon", () => {
  it("relit la saisie et refuse les doublons, le vide et l'illisible", () => {
    expect(normaliserLignes([{ articleId: ID, quantite: "2,5" }, { articleId: "" }], "chantier")).toMatchObject([{ articleId: ID, quantite: 2500 }]);
    expect(() => normaliserLignes([], "chantier")).toThrow("au moins un article");
    expect(() => normaliserLignes([{ articleId: ID, quantite: "abc" }], "chantier")).toThrow("quantité illisible");
    expect(() => normaliserLignes([{ articleId: ID, quantite: "1" }, { articleId: ID, quantite: "2" }], "chantier")).toThrow("deux fois");
  });

  it("ne crée un article que par une entrée", () => {
    const l = [{ articleId: "nouveau", quantite: "3", designation: "Ciment", unite: "piece", materiel: "non" }];
    expect(normaliserLignes(l, "livraison")[0].nouveau).toMatchObject({ designation: "Ciment", materiel: false });
    expect(() => normaliserLignes(l, "chantier")).toThrow("bon d'entrée");
  });

  it("ne prête que du matériel et ne consomme que des matériaux", () => {
    const article = (materiel: boolean) => ({ designation: "X", unite: "piece" as const, materiel });
    expect(refusArticle("pret", article(false), 1000)).toContain("matériau");
    expect(refusArticle("chantier", article(true), 1000)).toContain("matériel");
    expect(refusArticle("pret", article(true), 1000)).toBeNull();
    expect(refusArticle("pret", article(true), 1500)).toContain("entiers");
  });

  it("accepte moins avec une raison, jamais plus", () => {
    const l = (acceptee: number) => [{ designation: "Ciment", unite: "piece" as const, quantite: 5000, acceptee }];
    expect(refusQuantites(l(5000), null)).toBeNull();
    expect(refusQuantites(l(4000), null)).toContain("pourquoi");
    expect(refusQuantites(l(4000), "un sac percé")).toBeNull();
    expect(refusQuantites(l(6000), "x")).toContain("pas plus");
    expect(refusQuantites(l(0), "x")).toContain("refusez");
  });

  it("ne propose pas l'arrivée d'un autre site à la saisie", () => {
    expect(naturesDe("entree")).not.toContain("transfert_recu");
  });
});

it("lit l'état du stock et le retard d'un prêt", () => {
  expect([-1, 0, 10, 11].map((r) => etatStock(r, 10))).toEqual(["negatif", "vide", "alerte", "ok"]);
  expect(etatStock(1, 0)).toBe("ok");
  expect(resteDehors(3000, 4000)).toBe(0);
  expect([pretEnRetard(null, "2026-12-30"), pretEnRetard("2026-12-30", "2026-12-30"), pretEnRetard("2026-12-29", "2026-12-30")]).toEqual([false, false, true]);
});
