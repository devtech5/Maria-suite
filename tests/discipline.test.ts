import { describe, expect, it } from "vitest";

import {
  ajouterMois,
  ajouterOuvrables,
  antecedentValable,
  joursCalendaires,
  peutConduire,
  peutEtreDecide,
  peutSignaler,
  quiDecide,
  refusSanction,
  sanctionsPermises,
  voitDossier,
  type ActeurDiscipline,
  type EtatDossier,
} from "@/modules/discipline/regles";
import { gestesConge } from "@/modules/presences/calcul";

const T = (s: string) => new Date(`${s}Z`);
const acteur = (a: Partial<ActeurDiscipline>): ActeurDiscipline => ({ userId: "u", employeeId: "e", equipe: new Set(), consulter: false, prononcer: false, avertir: false, ...a });

describe("délais", () => {
  it("compte les mois sans déborder d'un mois court", () => {
    expect(ajouterMois("2026-11-30", 3)).toBe("2027-02-28");
    expect(ajouterMois("2026-12-15", 3)).toBe("2027-03-15");
  });
  it("saute dimanches et jours fériés, pas les samedis", () => {
    // Vendredi 1er janvier 2027 ; samedi 2, lundi 4.
    expect(ajouterOuvrables("2027-01-01", 2, new Set())).toBe("2027-01-04");
    expect(ajouterOuvrables("2026-12-31", 1, new Set(["2027-01-01"]))).toBe("2027-01-02");
    expect(ajouterOuvrables("2027-01-04", 15, new Set())).toBe("2027-01-21");
  });
  it("une sanction de plus de six mois n'en appuie plus une autre", () => {
    expect(antecedentValable("2026-07-10", "2027-01-10")).toBe(true);
    expect(antecedentValable("2026-07-10", "2027-01-11")).toBe(false);
  });
  it("une mise à pied se compte en jours de calendrier, bornes incluses", () => {
    expect(joursCalendaires("2027-01-08", "2027-01-11")).toBe(4);
  });
});

describe("prononcer", () => {
  const maintenant = T("2027-01-15T10:00:00");
  const pret: EtatDossier = { statut: "explique", connuLe: "2027-01-04", remiseLe: T("2027-01-10T10:00:00"), delaiHeures: 72 };
  const c = { aujourdhui: "2027-01-15", maintenant, limite: "2027-02-01", contrat: "cdi" };
  const averti = { sanction: "avertissement" as const, fauteLourde: false, debut: null, fin: null };
  const refus = (d: Partial<EtatDossier>, s: object = {}, k: object = {}) => refusSanction({ ...pret, ...d }, { ...averti, ...s }, { ...c, ...k });

  it("passe quand la procédure est suivie", () => expect(refus({})).toBeNull());
  it("refuse sans demande d'explications", () => expect(refus({ statut: "signale" })).toMatch(/explications/));
  it("attend la remise, puis la fin des 72 heures", () => {
    expect(refus({ statut: "demande", remiseLe: null })).toMatch(/remise/);
    expect(refus({ statut: "demande", remiseLe: T("2027-01-12T10:01:00") })).toMatch(/court encore/);
    expect(refus({ statut: "demande", remiseLe: T("2027-01-12T10:00:00") })).toBeNull();
    expect(peutEtreDecide({ ...pret, statut: "demande", remiseLe: T("2027-01-12T10:00:00") }, maintenant)).toBe(true);
  });
  it("ne sanctionne pas deux fois", () => {
    expect(refus({ statut: "sanctionne" })).toMatch(/deux fois/);
    expect(refus({ statut: "classe" })).toMatch(/deux fois/);
  });
  it("refuse passé trois mois, ou passé le délai de notification", () => {
    expect(refus({ connuLe: "2026-10-15" })).toBeNull();
    expect(refus({ connuLe: "2026-10-14" })).toMatch(/3 mois/);
    expect(refus({}, {}, { limite: "2027-01-14" })).toMatch(/15 jours/);
    expect(refus({}, {}, { limite: "2027-01-15" })).toBeNull();
  });
  it("tient la durée de chaque mise à pied", () => {
    const pied = (sanction: string, debut: string | null, fin: string | null) => refus({}, { sanction, debut, fin });
    expect(pied("mise_a_pied_1", "2027-01-18", "2027-01-20")).toBeNull();
    expect(pied("mise_a_pied_1", "2027-01-18", "2027-01-21")).toMatch(/compte 4/);
    expect(pied("mise_a_pied_2", "2027-01-18", "2027-01-25")).toBeNull();
    expect(pied("mise_a_pied_2", "2027-01-18", "2027-01-26")).toMatch(/compte 9/);
    expect(pied("mise_a_pied_2", "2027-01-18", "2027-01-20")).toMatch(/compte 3/);
    expect(pied("mise_a_pied_1", "2027-01-14", "2027-01-15")).toMatch(/passé/);
    expect(pied("mise_a_pied_1", null, null)).toMatch(/Indiquez/);
  });
  it("un CDD ne se rompt que pour faute lourde", () => {
    const l = { sanction: "licenciement" };
    expect(refus({}, l, { contrat: "cdd" })).toMatch(/faute lourde/);
    expect(refus({}, { ...l, fauteLourde: true }, { contrat: "cdd" })).toBeNull();
    expect(refus({}, l)).toBeNull();
  });
});

describe("qui voit, qui décide", () => {
  const d = { employeeId: "x", salarieUserId: "ux", signaleParUserId: "chef", statut: "signale" as const, demandeeLe: null };
  const chef = acteur({ userId: "chef", equipe: new Set(["x"]) });
  const pdg = acteur({ userId: "pdg", employeeId: "p", prononcer: true, consulter: true });

  it("la personne ne voit rien avant la demande, même avec tous les droits", () => {
    const elle = acteur({ userId: "ux", employeeId: "x", prononcer: true, consulter: true, avertir: true, equipe: new Set(["x"]) });
    expect(voitDossier(elle, d)).toBe(false);
    expect(voitDossier(elle, { ...d, statut: "demande", demandeeLe: new Date() })).toBe(true);
    expect(peutConduire(elle, d)).toBe(false);
    expect(sanctionsPermises(elle, d)).toEqual([]);
    expect(peutSignaler(elle, "x")).toBe(false);
  });
  it("le supérieur rapporte et suit, la direction décide", () => {
    expect(peutSignaler(chef, "x")).toBe(true);
    expect(peutSignaler(chef, "y")).toBe(false);
    expect(voitDossier(chef, d)).toBe(true);
    expect(peutConduire(chef, d)).toBe(false);
    expect(sanctionsPermises(pdg, d)).toHaveLength(4);
    expect(voitDossier(acteur({}), d)).toBe(false);
  });
  it("la délégation ne couvre que l'avertissement, et l'équipe", () => {
    const delegue = { ...chef, avertir: true };
    expect(sanctionsPermises(delegue, d)).toEqual(["avertissement"]);
    expect(sanctionsPermises(delegue, { employeeId: "y", salarieUserId: null })).toEqual([]);
  });
});

it("une absence imposée ne se touche par personne depuis les congés", () => {
  const gestes = gestesConge({ statut: "approuve", debut: "2027-01-18", sien: true, impose: true }, { valider: true, administrer: true }, "2027-01-10");
  expect(Object.values(gestes).some(Boolean)).toBe(false);
});

describe("qui décide", () => {
  const c = (userId: string, roleCle: string, proprietaire = false) => ({ userId, roleCle, proprietaire });
  const tous = [c("proprio", "proprietaire", true), c("info", "responsable_informatique"), c("dg", "directeur-general")];

  it("la PDG seule, même face à qui détient tous les droits", () => {
    expect(quiDecide([...tous, c("pdg", "pdg")])).toEqual(["pdg"]);
  });
  it("le propriétaire tant que la PDG n'a pas de compte, jamais l'informatique", () => {
    expect(quiDecide(tous)).toEqual(["proprio"]);
    expect(quiDecide([c("info", "responsable_informatique")])).toEqual([]);
  });
});
