import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { journauxChantier, memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { creerProjetDans } from "@/modules/projets/creation";
import { FICHE_VIDE } from "@/modules/projets/journal-fiche";
import { ETAPES, MATERIEL, POINTS_CONTROLE } from "@/modules/technicien/regles";
import {
  chantiersDuTechnicien,
  chiffresHebdo,
  cocherEtapePlanPour,
  controlesDuProjet,
  declarerPretPour,
  enregistrerControlePour,
  enregistrerHebdoPour,
  hebdoDeLaSemaine,
  leverReservePour,
  marquerHebdoVuPour,
  modifierPlanPour,
  ouvrirPlanPour,
  planDe,
} from "@/modules/technicien/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

vi.mock("next/server", () => ({ after: (f: () => unknown) => f() }));

const LUNDI = "2026-12-28";
const JOUR = "2026-12-29";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autreOrg: string;
let technicien: string;
let conducteur: string;
let projet: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: technicien } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre"));
  conducteur = newId();
  await db.insert(users).values({ id: conducteur, fullName: "Conducteur", email: `${conducteur}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: "conducteur", name: "Conducteur" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId: conducteur, roleId, status: "actif" });
  ({ id: projet } = await db.transaction((tx) => creerProjetDans(tx, org, { nom: "Villa", responsableUserId: conducteur }, conducteur)));
});
afterAll(async () => fermer());

describe("espace technicien sur une vraie base", () => {
  it("préparation : un seul plan, prêt une fois tout réuni, figé ensuite", async () => {
    expect(await ouvrirPlanPour(org, technicien, projet, "2026-12-01")).toBe("PT-2026-00001");
    await expect(ouvrirPlanPour(org, technicien, projet, "2026-12-01")).rejects.toThrow(/déjà/);
    await expect(ouvrirPlanPour(autreOrg, technicien, projet, "2026-12-01")).rejects.toThrow(/introuvable/);
    const saisie = { debut: "2026-12-01", objectifs: "Livrer", contraintes: "", avis: "sous_conditions", materiel: Object.fromEntries(MATERIEL.map((m) => [m.cle, "present"])) };
    await expect(modifierPlanPour(org, technicien, projet, saisie)).rejects.toThrow(/contraintes/);
    await modifierPlanPour(org, technicien, projet, { ...saisie, contraintes: "Sol argileux" });
    await expect(declarerPretPour(org, conducteur, projet, true)).rejects.toThrow(/Il manque/);
    const lui = { userId: technicien, nom: "Technicien" };
    await expect(cocherEtapePlanPour(org, lui, projet, "receptionner", true, JOUR)).rejects.toThrow(/prêt/);
    for (const e of ETAPES.filter((x) => x.phase === "etudes" || x.phase === "planification")) await cocherEtapePlanPour(org, lui, projet, e.cle, true, JOUR);
    await declarerPretPour(org, conducteur, projet, true);
    const plan = await planDe(org, projet);
    expect([plan?.etapes.length, plan?.pretPar]).toEqual([11, "Conducteur"]);
    await expect(cocherEtapePlanPour(org, lui, projet, "plans", false, JOUR)).rejects.toThrow(/rouvrez/);
    await cocherEtapePlanPour(org, lui, projet, "implantation", true, JOUR);
  });

  it("contrôle : chaque défaut ouvre une réserve, levée une seule fois", async () => {
    const points = POINTS_CONTROLE.qualite.map((libelle, i) => ({ libelle, resultat: i < 2 ? ("non_conforme" as const) : ("conforme" as const), observation: i < 2 ? "À reprendre" : null }));
    const saisie = { nature: "qualite", jour: JOUR, ouvrage: "Semelles", points, observations: null, presents: null, chargeDe: "Équipe maçonnerie", echeance: null };
    await expect(enregistrerControlePour(org, technicien, projet, saisie, JOUR, [])).rejects.toThrow(/Fixez la date/);
    const r = await enregistrerControlePour(org, technicien, projet, { ...saisie, echeance: "2026-12-31" }, JOUR, [conducteur]);
    expect(r).toMatchObject({ numero: "CTL-2026-00001", reserves: 2 });
    const [c] = await controlesDuProjet(org, projet);
    expect(await controlesDuProjet(autreOrg, projet)).toEqual([]);
    await expect(leverReservePour(org, technicien, projet, c.reserves[0].id, " ", JOUR)).rejects.toThrow(/corrigé/);
    await expect(leverReservePour(autreOrg, technicien, projet, c.reserves[0].id, "ok", JOUR)).rejects.toThrow();
    await leverReservePour(org, technicien, projet, c.reserves[0].id, "Repris et vérifié", JOUR);
    await expect(leverReservePour(org, technicien, projet, c.reserves[0].id, "Encore", JOUR)).rejects.toThrow(/déjà levée/);
    const [vue] = await chantiersDuTechnicien(org, "2027-01-02");
    expect([vue.reservesOuvertes, vue.reservesEnRetard, vue.hebdo]).toEqual([1, 1, null]);
  });

  it("rapport : additionne les fiches, se fige à la transmission, se ferme une fois vu", async () => {
    const fiche = (jour: string, executee: number) => ({
      id: newId(),
      organizationId: org,
      projetId: projet,
      jour,
      modele: "suivi" as const,
      redigeParUserId: technicien,
      fiche: { ...FICHE_VIDE, personnel: [{ fonction: "Maçon", hommes: 4, femmes: 1, observation: null }], travaux: [{ designation: "Fouilles", unite: "m3", prevue: 30_000, executee }] },
    });
    await db.insert(journauxChantier).values([fiche("2026-12-24", 5_000), fiche(LUNDI, 7_000), fiche(JOUR, 3_000)]);
    expect(await chiffresHebdo(org, projet, LUNDI, JOUR)).toMatchObject({
      joursTenus: 2,
      journeesHomme: 10,
      travaux: [{ semaine: 10_000, cumul: 15_000 }],
      controles: 1,
      nonConformites: 2,
      reservesOuvertes: 1,
      reservesLevees: 1,
    });
    const textes = { bilan: "Fouilles à moitié", difficultes: null, besoins: null, semaineProchaine: null };
    const options = { transmettre: true, aujourdhui: JOUR, aPrevenir: [conducteur] };
    await expect(enregistrerHebdoPour(org, technicien, projet, LUNDI, { ...textes, bilan: " " }, options)).rejects.toThrow(/bilan/);
    expect(await enregistrerHebdoPour(org, technicien, projet, LUNDI, textes, { ...options, transmettre: false })).toBeNull();
    expect(await enregistrerHebdoPour(org, technicien, projet, LUNDI, textes, options)).toBe("RHC-2026-00001");
    await db.insert(journauxChantier).values(fiche("2026-12-30", 9_000));
    expect((await hebdoDeLaSemaine(org, projet, LUNDI))?.chiffres?.journeesHomme).toBe(10);
    // Transmis de nouveau : même numéro, chiffres du moment.
    expect(await enregistrerHebdoPour(org, technicien, projet, LUNDI, textes, { ...options, aujourdhui: "2026-12-30" })).toBe("RHC-2026-00001");
    expect((await hebdoDeLaSemaine(org, projet, LUNDI))?.chiffres?.journeesHomme).toBe(15);
    await expect(marquerHebdoVuPour(org, technicien, projet, LUNDI, null)).rejects.toThrow(/autre responsable/);
    await marquerHebdoVuPour(org, conducteur, projet, LUNDI, "Bien");
    await expect(enregistrerHebdoPour(org, technicien, projet, LUNDI, textes, options)).rejects.toThrow(/vu/);
  });
});
