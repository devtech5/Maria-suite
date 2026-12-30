import { describe, expect, it } from "vitest";

import { droitsDuPoste } from "@/lib/droits/roles-postes";
import { categorieDuRole, entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import type { Droit } from "@/lib/droits/catalogue";
import { TOUTES_LES_ENTREES, cheminMasque, groupesVisibles } from "@/lib/navigation";

const voit = (cleRole: string, href: string) => !cheminMasque(href, entreesMasqueesDuRole(cleRole));

describe("rubriques du menu par rôle (feuille du 17 décembre 2026)", () => {
  it("range chaque rôle dans sa catégorie", () => {
    expect(categorieDuRole("gerant")).toBe("gerant");
    expect(categorieDuRole("gerant-modifie-2")).toBe("gerant");
    expect(categorieDuRole("pdg")).toBe("pdg");
    expect(categorieDuRole("responsable-informatique-et-communication")).toBe("informatique_communication");
    expect(categorieDuRole("receptionniste")).toBe("reception");
    expect(categorieDuRole("architecte")).toBe("architecture");
    expect(categorieDuRole("technicien-btp")).toBe("etudes");
    expect(categorieDuRole("architecte-d-interieur")).toBe("architecture_interieure");
    // Un métier à part pour son tableau de bord seulement : même menu, mêmes droits.
    expect(entreesMasqueesDuRole("architecte-d-interieur")).toEqual(entreesMasqueesDuRole("architecte"));
    expect(droitsDuPoste("Architecte d'intérieur")).toEqual(droitsDuPoste("Architecte"));
    for (const cle of ["architecte", "responsable-qhse", "geologue", "directeur-technique"]) expect(entreesMasqueesDuRole(cle), cle).toEqual(entreesMasqueesDuRole("technicien-btp"));
    expect(entreesMasqueesDuRole("drh")).toEqual(entreesMasqueesDuRole("responsable_rh"));
    expect(entreesMasqueesDuRole("dsi")).toEqual(entreesMasqueesDuRole("informaticien"));
    // L'assistante de la PDG n'a pas le menu de la PDG.
    expect(voit("assistante-de-la-pdg", "/tresorerie")).toBe(false);
    expect(categorieDuRole(null)).toBeNull();
  });

  it("ne masque rien à l'admin : PDG, responsable informatique (et communication)", () => {
    for (const cle of ["pdg", "responsable_informatique", "responsable-informatique-et-communication"]) {
      expect(entreesMasqueesDuRole(cle), cle).toEqual([]);
    }
  });

  it("ne cite que des entrées réelles du menu", () => {
    const hrefs = new Set(TOUTES_LES_ENTREES.map((e) => e.href));
    for (const cle of ["collaborateur", "secretaire", "comptable", "gerant", "chef_projet"]) {
      for (const href of entreesMasqueesDuRole(cle)) expect(hrefs.has(href), href).toBe(true);
    }
  });

  it("Magasins de chantier : le magasinier, le pôle BTP, la logistique et la gérance", () => {
    for (const cle of ["magasinier", "chef_projet", "logistique", "gerant", "gerant_adjoint", "pdg"]) expect(voit(cle, "/magasin"), cle).toBe(true);
    for (const cle of ["comptable", "commercial", "secretaire"]) expect(voit(cle, "/magasin"), cle).toBe(false);
  });

  it("Finance : comptable et admin ; le bon de caisse à tous", () => {
    expect(voit("comptable", "/tresorerie")).toBe(true);
    expect(voit("comptable", "/paie")).toBe(true);
    expect(voit("gerant", "/tresorerie")).toBe(false);
    expect(voit("responsable_rh", "/paie")).toBe(false);
    expect(voit("collaborateur", "/tresorerie/caisse")).toBe(true);
    expect(voit("collaborateur", "/tresorerie/caisse/bons/01a12ab8-7c29-721f-9bf5-41383e416059")).toBe(true);
    expect(voit("collaborateur", "/comptabilite")).toBe(false);
  });

  it("Réceptionniste : ni bon de caisse, ni bon de commande interne, ni budget (30 décembre 2026)", () => {
    for (const cle of ["receptionniste", "receptionniste-modifie"]) {
      for (const href of ["/tresorerie/caisse", "/tresorerie/caisse/commandes", "/tresorerie/caisse/bons/01a12ab8-7c29-721f-9bf5-41383e416059", "/budgets"]) expect(voit(cle, href), href).toBe(false);
      expect(voit(cle, "/besoins")).toBe(true);
    }
  });

  it("Journal : l'administration en entier, l'assistant(e) pour son équipe", () => {
    const menu = (cle: string, droits: readonly Droit[]) => groupesVisibles(droits, [], entreesMasqueesDuRole(cle)).flatMap((g) => g.modules.map((m) => m.href));
    expect(menu("assistant", droitsDuPoste("Assistant(e)"))).toContain("/journal");
    expect(droitsDuPoste("Assistant(e)")).not.toContain("organisation.journal.consulter");
    expect(menu("receptionniste", droitsDuPoste("Réceptionniste"))).not.toContain("/journal");
    expect(menu("comptable", ["organisation.journal.equipe"])).not.toContain("/journal");
    // On n'attribue qu'un rôle dont on détient tous les droits : la PDG attribue celui de l'assistant(e).
    expect(droitsDuPoste("PDG")).toEqual(expect.arrayContaining([...droitsDuPoste("Assistant(e)")]));
  });

  it("Personnel : responsable RH, gérant, PDG, responsable informatique ; le reste des RH à tous", () => {
    expect(voit("responsable_rh", "/rh")).toBe(true);
    expect(voit("gerant", "/rh")).toBe(true);
    expect(voit("comptable", "/rh")).toBe(false);
    expect(voit("collaborateur", "/rh")).toBe(false);
    expect(voit("collaborateur", "/presences")).toBe(true);
    expect(voit("collaborateur", "/planning")).toBe(true);
  });

  it("Terrain au pôle BTP, Commerce aux commerciaux, au gérant et au pôle BTP", () => {
    expect(voit("chef_projet", "/projets")).toBe(true);
    expect(voit("architecte", "/calculs")).toBe(true);
    expect(voit("chef_projet", "/rh/intervenants")).toBe(true);
    expect(voit("comptable", "/projets")).toBe(false);
    expect(voit("commercial", "/commercial")).toBe(true);
    expect(voit("gerant", "/commercial")).toBe(true);
    expect(voit("secretaire", "/commercial")).toBe(false);
  });

  it("Sécurité : les visiteurs à qui tient un accueil ; Pilotage, Équipe et Archives à tous", () => {
    for (const cle of [
      "receptionniste",
      "receptionniste-modifie",
      "secretaire-receptionniste",
      "secretaire",
      "accueil_securite",
      "hotesse-d-accueil",
      "gardien",
      "standardiste",
      "gerant_adjoint",
    ]) {
      expect(voit(cle, "/visiteurs"), cle).toBe(true);
      expect(voit(cle, "/visiteurs/presents"), cle).toBe(true);
    }
    expect(voit("collaborateur", "/visiteurs")).toBe(false);
    expect(voit("comptable", "/visiteurs")).toBe(false);
    for (const href of ["/rapports", "/messagerie", "/archives/dossiers", "/courrier"]) expect(voit("collaborateur", href), href).toBe(true);
  });

  it("rend à chaque poste le menu de son métier (30 décembre 2026)", () => {
    expect(entreesMasqueesDuRole("directeur-general")).toEqual([]);
    expect(voit("caissier", "/tresorerie")).toBe(true);
    expect(voit("caissier", "/comptabilite")).toBe(false);
    expect(voit("responsable-des-achats", "/achats")).toBe(true);
    expect(voit("chauffeur-livreur", "/parc-auto")).toBe(true);
    expect(voit("technicien-biomedical", "/actifs")).toBe(true);
    expect(voit("juriste", "/marches")).toBe(true);
    expect(voit("charge-de-recherche-de-financement", "/projets")).toBe(true);
    expect(voit("analyste-financier", "/comptabilite")).toBe(true);
    // Le gérant reste sans Finance.
    expect(voit("gerant", "/comptabilite")).toBe(false);
  });

  it("Assistant(e) : projets et ventes en lecture, ni finance ni dossiers du personnel", () => {
    for (const cle of ["assistant", "assistant-de-direction"]) {
      for (const href of ["/projets", "/projets/suivi", "/commercial", "/commercial/factures", "/visiteurs"]) expect(voit(cle, href), href).toBe(true);
      for (const href of ["/tresorerie", "/comptabilite", "/paie", "/rh", "/commercial/prospection"]) expect(voit(cle, href), href).toBe(false);
    }
    const droits = droitsDuPoste("Assistant(e)");
    expect(droits).toEqual(expect.arrayContaining(["projet.consulter", "taches.attribuer", "courrier.imputer", "planning.direction.gerer"]));
    for (const d of ["projet.gerer", "commercial.piece.gerer", "conges.valider", "taches.rapport.suivre", "personnes.consulter"]) expect(droits).not.toContain(d);
    expect(categorieDuRole("assistant-comptable")).toBe("secretariat");
  });

  it("Administration : gérant ; contrats aussi aux RH", () => {
    expect(voit("gerant", "/marches")).toBe(true);
    expect(voit("collaborateur", "/marches")).toBe(false);
    expect(voit("responsable-projet", "/marches")).toBe(false);
    expect(voit("architecte", "/marches")).toBe(false);
    expect(voit("informaticien", "/marches")).toBe(true);
    expect(voit("responsable_rh", "/contrats")).toBe(true);
    expect(voit("responsable_rh", "/marches")).toBe(false);
  });
});
