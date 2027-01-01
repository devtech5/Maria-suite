import { describe, expect, it } from "vitest";

import { droitConnu, presetRole } from "@/lib/droits/catalogue";
import { cleRoleDuPoste, droitsDuPoste, FAMILLES_POSTES, familleDuPoste, motsDuLibelle, presetDuPoste, roleDuPoste } from "@/lib/droits/roles-postes";
import { POSTES_DE_DEPART } from "@/modules/personnes/postes";

describe("rôle d'un poste", () => {
  it("réduit le libellé à ses mots, sans accent ni marque du féminin", () => {
    expect(motsDuLibelle("Directeur(trice) général(e)")).toBe("directeur general");
    expect(motsDuLibelle("Magasinier(ère)")).toBe("magasinier");
    expect(motsDuLibelle("Homme de main / Protocole")).toBe("homme de main protocole");
    expect(motsDuLibelle("Agent d'entretien")).toBe("agent d entretien");
  });

  it("rejoint le rôle fourni qui porte le même métier, sans doublon dans la liste", () => {
    expect(presetDuPoste("Comptable")?.cle).toBe("comptable");
    expect(presetDuPoste("Chef de projet")?.cle).toBe("chef_projet");
    expect(presetDuPoste("Commercial(e)")?.cle).toBe("commercial");
    expect(presetDuPoste("Gérant(e)")?.cle).toBe("gerant");
    expect(presetDuPoste("Magasinier(ère)")?.cle).toBe("magasinier");
    expect(presetDuPoste("Secrétaire")?.cle).toBe("secretaire");
    expect(presetDuPoste("Responsable des ressources humaines")?.cle).toBe("responsable_rh");
    expect(presetDuPoste("Responsable informatique")?.cle).toBe("responsable_informatique");
    expect(presetDuPoste("Informaticien")).toBeUndefined();
    expect(presetDuPoste("Architecte")).toBeUndefined();
  });

  it("ne rejoint jamais le rôle du propriétaire", () => {
    expect(presetDuPoste("Propriétaire")).toBeUndefined();
    const role = roleDuPoste("Propriétaire", "0192f0aa-0000-7000-8000-000000000000");
    expect(role.genre).toBe("compose");
    expect(role.cle).toBe("poste-proprietaire");
  });

  it("range chaque poste dans sa famille de métier", () => {
    const familles = Object.fromEntries(
      [
        "PDG",
        "Directeur(trice) général(e)",
        "Assistant(e) de direction",
        "Responsable administratif et financier",
        "Analyste financier(ère)",
        "Chargé(e) de recherche de financement",
        "Responsable projet",
        "Responsable de projets",
        "Caissier(ère)",
        "Chargé(e) des ressources humaines",
        "Homme de main / Protocole",
        "Protocole",
        "Gardien",
        "Informaticien",
        "Chauffeur-livreur",
        "Technicien(ne) biomédical(e)",
        "Technicien BTP",
        "Responsable commercial(e)",
        "Délégué(e) médical(e)",
        "Responsable des achats",
        "Graphiste",
        "Juriste",
        "Conducteur(trice) de travaux",
        "Contrôleur(se) de travaux",
        "Architecte", "Architecte d'intérieur",
        "Ménagère",
        "Agent d'entretien",
        "Réceptionniste",
      ].map((p) => [p, familleDuPoste(p).cle]),
    );
    expect(familles).toEqual({
      PDG: "pdg",
      "Directeur(trice) général(e)": "direction",
      "Assistant(e) de direction": "assistance_direction",
      Réceptionniste: "reception",
      "Responsable administratif et financier": "finance",
      "Analyste financier(ère)": "analyse",
      "Chargé(e) de recherche de financement": "financement",
      "Responsable projet": "projet",
      "Responsable de projets": "projet",
      "Caissier(ère)": "caisse",
      "Chargé(e) des ressources humaines": "rh",
      "Homme de main / Protocole": "protocole",
      Protocole: "protocole",
      Gardien: "securite",
      Informaticien: "informatique",
      "Chauffeur-livreur": "conduite",
      "Technicien(ne) biomédical(e)": "maintenance",
      "Technicien BTP": "etudes",
      "Responsable commercial(e)": "direction_commerciale",
      "Délégué(e) médical(e)": "commercial",
      "Responsable des achats": "achats",
      Graphiste: "communication",
      Juriste: "juridique",
      "Conducteur(trice) de travaux": "chantier",
      "Contrôleur(se) de travaux": "etudes",
      Architecte: "architecture",
      "Architecte d'intérieur": "architecture_interieure",
      Ménagère: "base",
      "Agent d'entretien": "base",
    });
  });

  it.each([
    ["finance", ["DAF", "RAF", "Directeur financier", "Directrice financière", "Directrice administrative et financière", "Directeur(trice) administratif(ve) et financier(ère)", "Chef comptable", "Trésorière"]],
    ["analyse", ["Aide-comptable", "Contrôleuse de gestion"]],
    ["direction_rh", ["DRH", "Directeur des ressources humaines", "Directrice RH"]],
    ["rh", ["Assistante RH", "Gestionnaire de paie", "Assistant DRH"]],
    ["direction_technique", ["Directeur technique", "DIRECTEUR TECHNIQUE", "Directrice des travaux", "Directeur de projet", "Directeur des opérations", "Responsable technique"]],
    ["projet", ["Responsable projet", "Responsable de projets"]],
    ["direction_informatique", ["DSI", "RSI", "Directeur des systèmes d'information", "Responsable du système d'information", "Directrice informatique"]],
    ["informatique_communication", ["Responsable informatique et communication"]],
    ["direction_commerciale", ["Directeur commercial", "Directrice commerciale"]],
    ["direction", ["DG", "Directrice générale", "Directeur général adjoint"]],
    ["pdg", ["PDG"]],
    ["assistance_direction", ["Assistant(e)", "Assistante de la PDG", "Assistant du directeur général", "Secrétaire de direction", "Assistante de la Présidente"]],
    ["secretariat", ["Assistant comptable", "Assistante du DAF", "Assistante de la direction technique"]],
    ["logistique", ["Responsable logistique", "Directeur logistique", "Chef des moyens généraux"]],
    ["architecture", ["Architecte", "Ingénieur(e) génie civil", "Dessinatrice", "Métreur(se)"]],
    ["qhse", ["Responsable QHSE", "Responsable sécurité chantier", "Responsable hygiène et environnement"]],
    ["securite", ["Agent de sécurité", "Gardien"]],
    ["mines", ["Géologue", "Ingénieur(e) des mines"]],
    ["etudes", ["Technicien BTP", "Géomètre-topographe", "Contrôleur(se) de travaux"]],
  ])("reconnaît les intitulés de la famille %s", (famille, postes) => {
    expect(Object.fromEntries(postes.map((p) => [p, familleDuPoste(p).cle]))).toEqual(Object.fromEntries(postes.map((p) => [p, famille])));
  });

  it("un poste de direction n'ouvre ni les caméras, ni le bilan, ni l'approbation des dépenses hors finance", () => {
    for (const p of ["DRH", "Directeur technique", "DSI", "RSI"]) {
      for (const d of ["securite.visionner", "bilan.consulter", "audit.consulter", "depense.approuver", "tresorerie.bon.approuver", "organisation.membre.gerer"]) expect(droitsDuPoste(p), `${p} : ${d}`).not.toContain(d);
    }
    expect(droitsDuPoste("Assistante de la PDG")).not.toContain("tresorerie.consulter");
  });

  it("donne à tout rôle de poste le compte de base, et rien que des droits connus", () => {
    const base = presetRole("collaborateur")!.droits;
    for (const famille of FAMILLES_POSTES) for (const d of famille.droits) expect(droitConnu(d), `${famille.cle} : ${d}`).toBe(true);
    for (const poste of POSTES_DE_DEPART) {
      const droits = droitsDuPoste(poste);
      expect(new Set(droits).size).toBe(droits.length);
      for (const d of base) expect(droits, poste).toContain(d);
      // Les paramètres de l'entreprise restent au propriétaire.
      expect(droits, poste).not.toContain("organisation.parametres.gerer");
    }
  });

  it("donne à chaque poste de départ une clé propre, qui n'est jamais celle d'un rôle fourni", () => {
    const composes = POSTES_DE_DEPART.map((p) => roleDuPoste(p, "x")).filter((r) => r.genre === "compose");
    const cles = composes.map((r) => r.cle);
    expect(new Set(cles).size).toBe(cles.length);
    for (const cle of cles) {
      expect(presetRole(cle)).toBeUndefined();
      expect(cle.length).toBeLessThanOrEqual(40);
      expect(cle).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(roleDuPoste("Ingénieur(e) génie civil")).toMatchObject({ genre: "compose", cle: "ingenieur-genie-civil", nom: "Ingénieur(e) génie civil" });
    expect(cleRoleDuPoste("!!", "0192f0aa-1234")).toBe("poste-0192f0aa");
  });

  it("donne au responsable projet un rôle à son nom, avec les droits du chef de projet", () => {
    expect(presetDuPoste("Responsable projet")).toBeUndefined();
    const role = roleDuPoste("Responsable projet");
    expect(role).toMatchObject({ genre: "compose", cle: "responsable-projet", nom: "Responsable projet" });
    expect(droitsDuPoste("Responsable projet")).toEqual(expect.arrayContaining([...presetRole("chef_projet")!.droits]));
  });

  it("dit dans sa description ce que le rôle ouvre et où il se modifie", () => {
    const role = roleDuPoste("Architecte");
    expect(role.genre === "compose" && role.description).toMatch(/Architecture et bureau d'études.*onglet Rôles/);
  });
});

describe("réceptionniste et caméras des postes (17 décembre 2026)", () => {
  it("la réceptionniste enregistre visiteurs et arrivées partout, dépose un fichier à faire approuver", () => {
    const droits = roleDuPoste("Réceptionniste");
    if (droits.genre !== "compose") throw new Error("rôle composé attendu");
    expect(droits.droits).toEqual(
      expect.arrayContaining(["visiteurs.accueillir", "visiteurs.superviser", "documents.gerer", "documents.signature.demander"]),
    );
    expect(droits.droits).not.toContain("securite.consulter");
  });

  it("le poste PDG garde les caméras, le gardien ne les a plus", () => {
    const pdg = roleDuPoste("PDG");
    const gardien = roleDuPoste("Gardien");
    if (pdg.genre !== "compose" || gardien.genre !== "compose") throw new Error("rôles composés attendus");
    expect(pdg.droits).toContain("securite.visionner");
    expect(gardien.droits).not.toContain("securite.visionner");
    const ric = roleDuPoste("Responsable informatique et communication");
    if (ric.genre !== "compose") throw new Error("rôle composé attendu");
    expect(ric.droits).toContain("securite.visionner");
  });
});
