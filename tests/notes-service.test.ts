import { describe, expect, it } from "vitest";

import { etatDuJour } from "@/modules/presences/calcul";
import { gestesNote, jourEntier, refusNote, repriseApres, texteNote } from "@/modules/presences/notes-regles";

const SEMAINE = [1, 2, 3, 4, 5];
const note = (du: string, au = du) => ({ du, au, libelle: "Journée accordée", ...texteNote(du, au, null) });

describe("note de service : jour férié", () => {
  it("la reprise saute le 1er janvier, même si l'année suivante n'est pas posée", () => {
    expect(repriseApres("2026-12-31", SEMAINE, new Set(), "CI")).toBe("2027-01-04");
    expect(repriseApres("2026-12-29", SEMAINE, new Set(["2026-12-30"]), "CI")).toBe("2026-12-31");
  });

  it("propose le texte, au singulier et au pluriel", () => {
    expect(jourEntier("2027-01-01")).toBe("vendredi 1er janvier 2027");
    const t = texteNote("2026-12-31", "2026-12-31", "2027-01-04");
    expect(t.objet).toBe("Journée du jeudi 31 décembre 2026 déclarée fériée et payée");
    expect(t.corps).toContain("Le travail reprendra le lundi 4 janvier 2027");
    expect(texteNote("2026-12-30", "2026-12-31", null).corps).toContain("sont déclarées fériées, chômées et payées");
  });

  it("refuse une période à l'envers, trop longue, trop ancienne, ou déjà chômée", () => {
    const refus = (du: string, au = du) => refusNote(note(du, au), "2026-12-30", SEMAINE);
    expect(refus("2026-12-31")).toBeNull();
    expect(refus("2026-11-28", "2026-11-30")).toMatch(/régularise/);
    expect(refus("2026-11-30")).toBeNull();
    expect(refus("2026-12-31", "2026-12-30")).toMatch(/précède/);
    expect(refus("2026-12-31", "2027-01-20")).toMatch(/15 jours/);
    expect(refus("2027-01-03")).toMatch(/pas travaillé/);
    expect(refusNote({ ...note("2026-12-31"), du: "2026-02-31" }, "2026-12-30", SEMAINE)).toMatch(/date valide/);
  });

  it("seule la direction publie et annule", () => {
    const accueil = new Set(["presences.gerer"]);
    const pdg = new Set(["budgets.direction.valider"]);
    expect(gestesNote("a_valider", accueil)).toEqual({ modifier: true, supprimer: true, publier: false, annuler: false });
    expect(gestesNote("a_valider", pdg).publier).toBe(true);
    expect(gestesNote("publiee", pdg)).toEqual({ modifier: false, supprimer: false, publier: false, annuler: true });
    expect(gestesNote("publiee", accueil).annuler).toBe(false);
  });

  it("qui vient un jour férié est présent, jamais en retard", () => {
    const c = { jour: "2026-12-31", aujourdhui: "2026-12-31", maintenant: "11:00", heureArrivee: "08:00", tolerance: 15, joursTravailles: SEMAINE, contrat: { debut: "2026-01-01", fin: null } };
    const presence = { arrivee: "10:00", derniere: "11:00" };
    expect(etatDuJour({ ...c, feries: new Map(), presence })).toMatchObject({ etat: "present", retard: 120 });
    expect(etatDuJour({ ...c, feries: new Map([["2026-12-31", "Accordée"]]), presence })).toMatchObject({ etat: "present", retard: 0 });
  });
});
