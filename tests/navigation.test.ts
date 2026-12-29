import { describe, expect, it } from "vitest";

import { avecDroitsDeTous, definitionDroit, presetRole, resoudreDroits } from "@/lib/droits/catalogue";
import {
  cheminMasque,
  bienvenueApresConnexion, destinationApresConnexion,
  domaineDe,
  entreeCourante,
  entreeMasquable,
  GROUPES_MODULES,
  groupesVisibles,
  raccourcisCompte,
  TOUTES_LES_ENTREES,
} from "@/lib/navigation";

const tous = GROUPES_MODULES.flatMap((g) => g.modules);
const modulesDe = (droits: string[]) => droits.map((d) => definitionDroit(d as never).moduleKey);

describe("groupesVisibles", () => {
  it("ne montre que les modules dont le rôle a le droit", () => {
    const groupes = groupesVisibles(["taches.consulter", "messagerie.utiliser"], ["taches", "messagerie"]);
    expect(groupes.map((g) => g.titre)).toEqual(["Équipe", "Ressources humaines"]);
    expect(groupes.flatMap((g) => g.modules.map((m) => m.href))).toEqual(["/messagerie", "/taches"]);
  });

  it("ouvre à tout compte, même d'un rôle sans aucun droit, la boîte mail et le bon de caisse", () => {
    // Un rôle composé vide, puis l'agent d'accueil, dont le rôle ne porte ni l'un ni l'autre.
    expect(presetRole("accueil_securite")!.droits).not.toEqual(expect.arrayContaining(["boite_mail.utiliser"]));
    expect(presetRole("accueil_securite")!.droits).not.toEqual(expect.arrayContaining(["tresorerie.bon.demander"]));
    for (const duRole of [new Set<never>(), resoudreDroits({ cleRole: "accueil_securite", estProprietaire: false })]) {
      const droits = avecDroitsDeTous(duRole);
      expect(droits.has("boite_mail.utiliser")).toBe(true);
      expect(droits.has("tresorerie.bon.demander")).toBe(true);
    }
    const hrefs = groupesVisibles(avecDroitsDeTous(new Set()), ["boite_mail", "tresorerie"]).flatMap((g) => g.modules.map((m) => m.href));
    expect(hrefs).toEqual(expect.arrayContaining(["/boite-mail", "/tresorerie/caisse"]));
    // Demander un bon n'ouvre pas les comptes : « Trésorerie » reste à qui la consulte.
    expect(hrefs).not.toContain("/tresorerie");
    expect(groupesVisibles(["tresorerie.consulter"], ["tresorerie"]).flatMap((g) => g.modules.map((m) => m.href))).toEqual(["/tresorerie"]);
  });

  it("cache un module fermé sur l'instance, même si le rôle a le droit", () => {
    expect(groupesVisibles(["securite.consulter"], [])).toEqual([]);
  });

  it("garde le transverse ouvert sans qu'il soit déclaré", () => {
    const groupes = groupesVisibles(["organisation.membre.gerer"], []);
    expect(groupes[0].modules.map((m) => m.href)).toEqual(["/membres"]);
  });

  it("montre tout à qui a tous les droits, dans l'ordre de la carte", () => {
    const droits = tous.map((m) => m.droit);
    const groupes = groupesVisibles(droits, modulesDe(droits));
    expect(groupes.flatMap((g) => g.modules)).toEqual(tous);
  });

  it("chaque domaine a une clé unique et un libellé court", () => {
    expect(new Set(GROUPES_MODULES.map((g) => g.cle)).size).toBe(GROUPES_MODULES.length);
    for (const g of GROUPES_MODULES) expect(g.court.length).toBeLessThanOrEqual(14);
  });

  it("chaque entrée a un libellé, une description et un chemin unique", () => {
    expect(new Set(tous.map((m) => m.href)).size).toBe(tous.length);
    for (const m of tous) {
      expect(m.libelle.trim()).not.toBe("");
      expect(m.description.trim()).not.toBe("");
      expect(m.href.startsWith(m.racine)).toBe(true);
    }
  });
});

describe("domaineDe", () => {
  it("allume l'entrée la plus précise", () => {
    expect(domaineDe("/rh/intervenants", GROUPES_MODULES)).toBe("terrain");
    expect(domaineDe("/rh/intervenants/abc", GROUPES_MODULES)).toBe("terrain");
    expect(domaineDe("/paie", GROUPES_MODULES)).toBe("finance");
    expect(domaineDe("/paie/bulletins/abc", GROUPES_MODULES)).toBe("finance");
    expect(domaineDe("/archives/dossiers", GROUPES_MODULES)).toBe("archives");
    expect(domaineDe("/archives", GROUPES_MODULES)).toBe("equipe");
    expect(domaineDe("/", GROUPES_MODULES)).toBe("pilotage");
    expect(domaineDe("/mot-de-passe", GROUPES_MODULES)).toBeNull();
  });
});

describe("destinationApresConnexion", () => {
  it("mène au tableau de bord par défaut", () => {
    expect(destinationApresConnexion(null)).toBe("/");
    expect(destinationApresConnexion("")).toBe("/");
  });

  it("revient à la page demandée avant la connexion", () => {
    expect(destinationApresConnexion("/commercial/factures")).toBe("/commercial/factures");
  });

  it("refuse tout ce qui sort du site", () => {
    for (const s of ["https://exemple.com", "//exemple.com", "/\\exemple.com", "javascript:alert(1)", "commercial"]) {
      expect(destinationApresConnexion(s)).toBe("/");
    }
  });

  it("ne renvoie pas vers la connexion elle-même", () => {
    expect(destinationApresConnexion("/connexion")).toBe("/");
  });

  it("ne tient ni l'accueil ni la bienvenue pour une page demandée", () => {
    expect(destinationApresConnexion("/accueil")).toBe("/");
    expect(destinationApresConnexion("/accueil?masque=1")).toBe("/");
    expect(destinationApresConnexion("/bienvenue?suite=/paie")).toBe("/");
  });

  it("passe par la bienvenue, qui garde la page demandée", () => {
    expect(bienvenueApresConnexion(null)).toBe("/bienvenue");
    expect(bienvenueApresConnexion("//exemple.com")).toBe("/bienvenue");
    expect(bienvenueApresConnexion("/stock?alerte=1&page=2")).toBe("/bienvenue?suite=%2Fstock%3Falerte%3D1%26page%3D2");
  });
});

describe("entreeCourante", () => {
  const entrees = [
    { href: "/accueil", racine: "/accueil" },
    { href: "/", racine: "/" },
    { href: "/tresorerie", racine: "/tresorerie" },
    { href: "/tresorerie/caisse", racine: "/tresorerie/caisse" },
    { href: "/commercial", racine: "/commercial" },
    { href: "/commercial/fournisseurs", racine: "/commercial/fournisseurs" },
  ];

  it("allume l'entrée la plus précise", () => {
    expect(entreeCourante("/tresorerie/caisse/12", entrees)).toBe("/tresorerie/caisse");
    expect(entreeCourante("/tresorerie/banques", entrees)).toBe("/tresorerie");
    expect(entreeCourante("/commercial/fournisseurs", entrees)).toBe("/commercial/fournisseurs");
    expect(entreeCourante("/commercial/factures", entrees)).toBe("/commercial");
  });

  it("n'allume le tableau de bord que sur sa propre page", () => {
    expect(entreeCourante("/", entrees)).toBe("/");
    expect(entreeCourante("/mot-de-passe", entrees)).toBeNull();
  });
});

describe("entrées du menu masquées à un compte", () => {
  const ID = "0193b0c4-7a1e-7c3d-9f00-1234567890ab";

  it("retire l'entrée du menu, sans toucher aux autres du même domaine", () => {
    const droits = ["securite.consulter", "visiteurs.annoncer"] as never[];
    const avant = groupesVisibles(droits, ["securite", "visiteurs"]).flatMap((g) => g.modules.map((m) => m.href));
    expect(avant).toEqual(expect.arrayContaining(["/securite", "/visiteurs"]));
    const apres = groupesVisibles(droits, ["securite", "visiteurs"], ["/securite"]).flatMap((g) => g.modules.map((m) => m.href));
    expect(apres).toContain("/visiteurs");
    expect(apres).not.toContain("/securite");
  });

  it("ferme la page et ses sous-pages, même par l'adresse", () => {
    expect(cheminMasque("/securite", ["/securite"])).toBe(true);
    expect(cheminMasque("/securite/cameras/nouvelle", ["/securite"])).toBe(true);
    expect(cheminMasque("/perdiem?statut=attente", ["/perdiem"])).toBe(true);
    expect(cheminMasque("/securite", [])).toBe(false);
    expect(cheminMasque("/visiteurs", ["/securite"])).toBe(false);
  });

  it("laisse l'entrée la plus précise décider : masquer Trésorerie laisse Bon de caisse", () => {
    expect(cheminMasque("/tresorerie", ["/tresorerie"])).toBe(true);
    expect(cheminMasque("/tresorerie/caisse", ["/tresorerie"])).toBe(false);
    expect(cheminMasque("/tresorerie/caisse", ["/tresorerie/caisse"])).toBe(true);
    expect(cheminMasque("/tresorerie", ["/tresorerie/caisse"])).toBe(false);
  });

  it("garde ouverte la fiche d'un objet qu'une autre entrée du module mène à ouvrir", () => {
    // Le registre du courrier masqué : le pli imputé s'ouvre toujours depuis « Mon courrier ».
    expect(cheminMasque("/courrier", ["/courrier"])).toBe(true);
    expect(cheminMasque(`/courrier/${ID}`, ["/courrier"])).toBe(false);
    // Tout le module masqué : plus rien du module ne s'ouvre.
    expect(cheminMasque(`/courrier/${ID}`, ["/courrier", "/courrier/mon-courrier", "/courriers"])).toBe(true);
    expect(cheminMasque("/courrier/mon-courrier", ["/courrier/mon-courrier"])).toBe(true);
  });

  it("ne masque jamais l'administration", () => {
    const membres = TOUTES_LES_ENTREES.find((e) => e.href === "/membres")!;
    expect(entreeMasquable(membres)).toBe(false);
    for (const href of ["/securite", "/visiteurs", "/perdiem", "/enquetes", "/courrier/mon-courrier", "/terrain"]) {
      const entree = TOUTES_LES_ENTREES.find((e) => e.href === href);
      expect(entree, href).toBeDefined();
      expect(entreeMasquable(entree!), href).toBe(true);
    }
  });

  it("retire aussi le raccourci du menu de compte", () => {
    expect(raccourcisCompte(["taches", "planning"]).map((r) => r.href)).toContain("/taches");
    expect(raccourcisCompte(["taches", "planning"], ["/taches"]).map((r) => r.href)).not.toContain("/taches");
  });
});
