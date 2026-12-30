import { afterEach, describe, expect, it } from "vitest";

import { proprietesTraduites } from "@/langue/proprietes";
import { enLangue, poserTextes, traduire } from "@/langue/traduire";
import { GROUPES_PARAMETRES, heureTexte, lireParametres, lireTextesPropres, parametre, PARAMETRES, type CleParametre } from "@/lib/parametres";
import { poserReglages, REGLAGES_PAR_DEFAUT } from "@/lib/reglages";
import { noteFinale } from "@/modules/taches/evaluations-regles";

afterEach(() => {
  poserReglages(REGLAGES_PAR_DEFAUT);
  poserTextes(null);
});
const regler = (parametres: Record<string, number>) => poserReglages({ ...REGLAGES_PAR_DEFAUT, parametres });

describe("les règles de gestion", () => {
  it("chacune a sa clé, et un départ dans ses bornes", () => {
    const cles = Object.values(GROUPES_PARAMETRES).flatMap((g) => Object.keys(g.regles));
    expect(new Set(cles).size).toBe(cles.length);
    for (const [cle, r] of Object.entries(PARAMETRES)) {
      expect(r.depart, cle).toBeGreaterThanOrEqual(r.min);
      expect(r.depart, cle).toBeLessThanOrEqual(r.max);
    }
  });
  it("sans réglage, le départ ; réglée, la valeur ; hors bornes en base, le départ", () => {
    expect(parametre("relanceDevisJours")).toBe(5);
    regler({ relanceDevisJours: 8 });
    expect(parametre("relanceDevisJours")).toBe(8);
    regler({ relanceDevisJours: 0 });
    expect(parametre("relanceDevisJours")).toBe(5);
  });
  it("les valeurs de départ s'acceptent, et ne s'enregistrent pas", () => {
    const depart = Object.fromEntries((Object.keys(PARAMETRES) as CleParametre[]).map((c) => [c, PARAMETRES[c].depart]));
    expect(lireParametres(depart)).toEqual({ valeurs: {} });
    expect(lireParametres({ ...depart, partTaches: 60, inconnue: 3 })).toEqual({ valeurs: { partTaches: 60 } });
  });
  it("refuse une valeur hors bornes, à virgule, ou deux règles qui se contredisent", () => {
    expect(lireParametres({ motDePasseMin: 4 })).toHaveProperty("erreur");
    expect(lireParametres({ partTaches: 60.5 })).toHaveProperty("erreur");
    expect(lireParametres({ limiteDossierJour: 3 })).toHaveProperty("erreur");
  });
  it("le calcul suit la règle", () => {
    expect(noteFinale(100, 200)).toBe(130);
    regler({ partTaches: 50 });
    expect(noteFinale(100, 200)).toBe(150);
  });
  it("écrit une heure", () => {
    expect([heureTexte(990), heureTexte(480), heureTexte(545)]).toEqual(["16 h 30", "8 h", "9 h 05"]);
  });
});

describe("les intitulés de l'entreprise", () => {
  const avec = (textes: Record<string, string>, langue: "fr" | "en" = "fr") => poserReglages({ ...REGLAGES_PAR_DEFAUT, langue, textes });

  it("remplacent un texte entier, en français aussi, et rien d'autre", () => {
    avec({ Clients: "Donneurs d'ordre" });
    expect(traduire(" Clients ")).toBe(" Donneurs d'ordre ");
    expect(traduire("Nouveaux Clients")).toBe("Nouveaux Clients");
    expect(proprietesTraduites("a", { children: "Clients", title: "Clients", href: "/x" })).toEqual({ children: "Donneurs d'ordre", title: "Donneurs d'ordre", href: "/x" });
    expect(proprietesTraduites("td", { children: "Clients", translate: "no" }).children).toBe("Clients");
  });
  it("ne traduisent ni date ni étiquette en français", () => {
    avec({ Clients: "Donneurs d'ordre" });
    expect(traduire("29 décembre 2026")).toBe("29 décembre 2026");
  });
  it("s'écrivent d'après l'écran anglais, et changent dès l'enregistrement", () => {
    poserTextes({ Clients: "Customers" });
    avec({}, "en");
    expect(traduire("Clients")).toBe("Customers");
    avec({ Customers: "Buyers" }, "en");
    expect(traduire("Clients")).toBe("Buyers");
    expect(enLangue("Clients")).toBe("Customers");
  });
  it("un nom de propriété d'objet n'est pas un intitulé", () => {
    avec({ Clients: "Donneurs d'ordre" });
    expect(traduire("constructor")).toBe("constructor");
  });
  it("se relisent : doublon et ligne à moitié vide refusés, ligne vide ignorée", () => {
    expect(lireTextesPropres([{ de: " Clients ", vers: "Acheteurs" }, { de: "", vers: "" }])).toEqual({ textes: { Clients: "Acheteurs" } });
    expect(lireTextesPropres([{ de: "Clients", vers: "" }])).toHaveProperty("erreur");
    expect(lireTextesPropres([{ de: "Clients", vers: "A" }, { de: "Clients", vers: "B" }])).toHaveProperty("erreur");
  });
});
