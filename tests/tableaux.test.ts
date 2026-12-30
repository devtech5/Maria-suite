import { describe, expect, it } from "vitest";

import { DROITS_DE_TOUS, PRESETS_ROLES, type Droit } from "@/lib/droits/catalogue";
import { FAMILLES_POSTES, roleDuPoste } from "@/lib/droits/roles-postes";
import { categorieDuRole, entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import { TOUTES_LES_ENTREES } from "@/lib/navigation";
import { POSTES_DE_DEPART } from "@/modules/personnes/postes";
import { blocPermis, CARTES, CARTES_MAX, CHIFFRE_DU_MODULE, composer, INDICATEURS, largeurs, part, PROFILS, profilDe, type CleCarte, type CleIndicateur } from "@/modules/tableaux/composition";
import { integration, journeeCommerciale } from "@/modules/tableaux/objectifs";

const ouvert = () => true;
const acces = (droits: Iterable<string>, masquees: readonly string[] = []) => ({ droits: new Set(droits) as Set<Droit>, moduleOuvert: ouvert, masquees });

/** Tous les comptes possibles : les rôles fournis et ceux que composent les postes. */
const COMPTES = [
  ...PRESETS_ROLES.map((r) => ({ nom: r.nom as string, cle: r.cle as string, droits: r.droits as readonly string[] })),
  ...[...POSTES_DE_DEPART, "DAF", "Directeur financier", "DRH", "Directeur technique", "DSI", "RSI", "Directeur commercial", "Responsable logistique", "Poste jamais vu"].flatMap((p) => {
    const r = roleDuPoste(p);
    return r.genre === "compose" ? [{ nom: p, cle: r.cle, droits: r.droits as readonly string[] }] : [];
  }),
];

describe("composition des tableaux de bord", () => {
  it.each(COMPTES)("$nom reçoit un tableau garni, dans ses droits et son menu", ({ cle, droits }) => {
    const a = acces(droits, entreesMasqueesDuRole(cle));
    const t = composer(categorieDuRole(cle), a);
    expect(t.titre).toBeTruthy();
    expect(t.indicateurs.length).toBeGreaterThanOrEqual(5);
    expect(t.cartes.length).toBeGreaterThanOrEqual(5);
    expect(t.cartes.length).toBeLessThanOrEqual(CARTES_MAX);
    for (const c of t.indicateurs) expect(blocPermis(INDICATEURS[c], a)).toBe(true);
    for (const c of t.cartes) expect(blocPermis(CARTES[c], a)).toBe(true);
    expect(new Set(t.cartes).size).toBe(t.cartes.length);
    expect(new Set(t.indicateurs).size).toBe(t.indicateurs.length);
  });

  it("chaque famille de poste a son profil, sans qu'une catégorie en ait deux", () => {
    const categories = Object.values(PROFILS).flatMap((p) => p.categories as readonly string[]);
    expect(new Set(categories).size).toBe(categories.length);
    for (const f of FAMILLES_POSTES) expect(profilDe(f.cle), f.cle).not.toBe("collaborateur");
  });

  it("un rôle inconnu retombe sur « Mon activité »", () => {
    expect(profilDe(null)).toBe("collaborateur");
    expect(profilDe("metier-a-venir")).toBe("collaborateur");
  });

  it("le métier change le contenu : comptable, commercial et réceptionniste ne se ressemblent pas", () => {
    const debut = (cle: string) => PROFILS[profilDe(cle)].cartes.slice(0, 4).join();
    expect(new Set(["comptable", "commercial", "reception", "responsable_informatique", "etudes"].map(debut)).size).toBe(5);
  });

  it("l'architecte d'intérieur a la vue du responsable projet, avec ses plans et ses finitions", () => {
    const role = roleDuPoste("Architecte d'intérieur");
    if (role.genre !== "compose") throw new Error("rôle fourni");
    const t = composer(categorieDuRole(role.cle), acces(role.droits, entreesMasqueesDuRole(role.cle)));
    expect(t.profil).toBe("architecte_interieur");
    // Rien n'est retiré par ses droits : tout ce que prévoit son profil s'affiche.
    expect(t.indicateurs).toEqual([...PROFILS.architecte_interieur.indicateurs]);
    expect(t.cartes).toEqual([...PROFILS.architecte_interieur.cartes]);
    expect(t.indicateurs).toEqual(expect.arrayContaining(["projets", "budget_projets", "depenses_projet", "plans_en_attente", "finitions"]));
  });

  it.each([
    ["DAF", "direction_financiere"],
    ["Directeur financier", "direction_financiere"],
    ["DRH", "direction_rh"],
    ["Directeur technique", "direction_technique"],
    ["DSI", "direction_informatique"],
    ["RSI", "direction_informatique"],
    ["Directeur commercial", "direction_commerciale"],
    ["Architecte", "architecture"],
    ["Responsable QHSE", "qhse"],
    ["Assistant(e) de direction", "assistanat"],
    ["Technicien BTP", "technicien"],
  ])("%s a son propre tableau, et ses droits en ouvrent les premiers blocs", (poste, profil) => {
    const role = roleDuPoste(poste);
    if (role.genre !== "compose") throw new Error("rôle fourni");
    const t = composer(categorieDuRole(role.cle), { ...acces([...role.droits, ...DROITS_DE_TOUS], entreesMasqueesDuRole(role.cle)), dirige: true });
    expect(t.profil).toBe(profil);
    expect(t.indicateurs.slice(0, 6)).toEqual(PROFILS[t.profil].indicateurs.slice(0, 6));
    expect(t.cartes.slice(0, 5)).toEqual(PROFILS[t.profil].cartes.slice(0, 5));
  });

  it("un bloc masqué du menu ou sans droit disparaît", () => {
    const t = composer("comptable", acces(["tresorerie.consulter", "comptabilite.ecriture.consulter"], ["/tresorerie"]));
    expect(t.cartes).not.toContain("flux");
    expect(t.indicateurs).toEqual(["tresorerie", "creances", "dettes", "marge_chantiers"]);
    expect(composer("comptable", acces([])).cartes).toEqual([]);
  });

  it("les chiffres des modules pointent sur des entrées du menu", () => {
    for (const href of Object.keys(CHIFFRE_DU_MODULE)) expect(TOUTES_LES_ENTREES.some((e) => e.href === href), href).toBe(true);
    for (const cle of Object.values(CHIFFRE_DU_MODULE)) expect(INDICATEURS[cle as CleIndicateur]).toBeDefined();
  });

  it("aucune rangée ne laisse de trou", () => {
    for (const { cle, droits } of COMPTES) {
      const l = largeurs(composer(categorieDuRole(cle), acces(droits, entreesMasqueesDuRole(cle))).cartes);
      let rangee = 0;
      for (const n of l) {
        rangee += n;
        expect(rangee).toBeLessThanOrEqual(6);
        if (rangee === 6) rangee = 0;
      }
      expect(rangee).toBe(0);
    }
    expect(largeurs(["flux", "projets"] as CleCarte[])).toEqual([6, 6]);
    expect(largeurs([])).toEqual([]);
  });

  it("part : entière, nulle sans base", () => {
    expect(part(1, 3)).toBe(33);
    expect(part(5, 0)).toBeNull();
    expect(part(-2, 10)).toBe(0);
  });
});

describe("objectifs des postes", () => {
  it("la semaine type s'arrête le vendredi", () => {
    expect(journeeCommerciale("2026-12-28")?.titre).toBe("Stratégie et appels");
    expect(journeeCommerciale("2027-01-02")).toBeNull();
  });
  it("l'intégration dure quatre-vingt-dix jours, en trois étapes", () => {
    expect(integration("2026-12-01", "2026-12-01")).toMatchObject({ rang: 1, titre: "Immersion" });
    expect(integration("2026-12-01", "2026-12-31")).toMatchObject({ rang: 31, titre: "Déploiement" });
    expect(integration("2026-10-01", "2026-12-29")).toMatchObject({ rang: 90, titre: "Accélération" });
    expect(integration("2026-01-01", "2026-12-29")).toBeNull();
    expect(integration("2027-01-05", "2026-12-29")).toBeNull();
  });
});
