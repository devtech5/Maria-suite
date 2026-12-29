import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { joursFeries, liensPlanning, lignesPlanning, membresProjet, projets, relevesPlanning } from "@/db/schema";
import { newId } from "@/lib/ids";
import { ajouterPostePour } from "@/modules/projets/dqe";
import {
  avancerLignePour,
  aujourdhuiDe,
  deplacerLignePour,
  enregistrerLignePour,
  figerReferencePour,
  genererDepuisDqePour,
  importerPlanningPour,
  planningDe,
  reglerPlanningPour,
  supprimerLignePour,
  type SaisieComplete,
} from "@/modules/projets/planificateur";
import { ecrireMspdi, lireMspdi } from "@/modules/projets/planificateur-mspdi";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let projet: string;
let jour: string;

const saisie = (titre: string, plus: Partial<SaisieComplete> = {}): SaisieComplete => ({
  titre,
  jalon: false,
  duree: 2,
  pasAvant: null,
  cout: null,
  notes: "",
  parentId: null,
  predecesseurs: [],
  affectations: [],
  ...plus,
});
const apres = (id: string, type = "fd", decalage = 0) => [{ id, type, decalage }];
const creer = async (s: SaisieComplete, p = projet) => (await enregistrerLignePour(org, user, p, null, s)).id;
const lire = async (p = projet) => (await planningDe(org, p, jour))!;
const ligne = async (id: string) => (await lire()).calcul.lignes.find((l) => l.ligne.id === id)!;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  jour = await aujourdhuiDe(org);
  projet = newId();
  await db.insert(projets).values({ id: projet, organizationId: org, code: "CH-050", nom: "Villas", statut: "en_cours", debut: "2027-01-04" });
  await db.insert(joursFeries).values({ id: newId(), organizationId: org, jour: "2027-01-05", libelle: "Férié d'essai" });
});
afterAll(async () => fermer());

describe("planificateur sur une vraie base", () => {
  let phase: string;
  let a: string;
  let b: string;

  it("naît à la première ligne et saute les fériés de l'entreprise", async () => {
    expect(await planningDe(org, projet, jour)).toBeNull();
    phase = await creer(saisie("Fondations"));
    a = await creer(saisie("Fouilles", { parentId: phase }));
    b = await creer(saisie("Semelles", { parentId: phase, duree: 3, predecesseurs: apres(a), affectations: [{ membreId: null, nom: "Équipe A", charge: 200 }] }));
    const p = await lire();
    expect(p.calcul.lignes.map((l) => [l.numero, l.debut, l.fin])).toEqual([
      ["1", "2027-01-04", "2027-01-09"],
      ["1.1", "2027-01-04", "2027-01-06"],
      ["1.2", "2027-01-07", "2027-01-09"],
    ]);
    expect(p.affectations).toEqual([{ ligneId: b, membreId: null, nom: "Équipe A", charge: 200 }]);
  });

  it("refuse les boucles, les liens vers une phase et vers un autre projet", async () => {
    await expect(enregistrerLignePour(org, user, projet, a, saisie("Fouilles", { predecesseurs: apres(b) }))).rejects.toThrow(/tournent en rond/);
    await expect(creer(saisie("X y", { predecesseurs: apres(phase) }))).rejects.toThrow(/est une phase/);
    const autre = newId();
    await db.insert(projets).values({ id: autre, organizationId: org, code: "CH-051", nom: "Autre", statut: "en_cours" });
    await expect(creer(saisie("Ailleurs", { predecesseurs: apres(a) }), autre)).rejects.toThrow(/n'existe plus/);
    await expect(enregistrerLignePour(org, user, autre, a, saisie("Volée"))).rejects.toThrow(/n'existe plus/);
    await expect(creer(saisie("Qui ?", { affectations: [{ membreId: newId(), nom: "", charge: 100 }] }))).rejects.toThrow(/membre de l'équipe/);
  });

  it("ne transforme pas en phase une tâche déjà reliée", async () => {
    await expect(creer(saisie("Sous-tâche", { parentId: b }))).rejects.toThrow(/dépendances/);
    await expect(deplacerLignePour(org, user, projet, b, "droite")).rejects.toThrow(/dépendances/);
  });

  it("déplace, change de niveau et garde un ordre net", async () => {
    const c = await creer(saisie("Murs"));
    await deplacerLignePour(org, user, projet, c, "haut");
    expect((await lire()).calcul.lignes.map((l) => l.ligne.titre)).toEqual(["Murs", "Fondations", "Fouilles", "Semelles"]);
    await deplacerLignePour(org, user, projet, c, "bas");
    await deplacerLignePour(org, user, projet, c, "droite");
    expect((await ligne(c)).numero).toBe("1.3");
    await deplacerLignePour(org, user, projet, c, "gauche");
    expect((await ligne(c)).numero).toBe("2");
    await expect(deplacerLignePour(org, user, projet, c, "gauche")).rejects.toThrow(/premier niveau/);
    await supprimerLignePour(org, user, projet, c);
  });

  it("fige la référence puis mesure l'écart", async () => {
    await figerReferencePour(org, user, projet);
    await enregistrerLignePour(org, user, projet, a, saisie("Fouilles", { duree: 4 }));
    expect((await ligne(b)).ecartRef).toBe(2);
    expect((await ligne(phase)).ecartRef).toBe(2);
    await reglerPlanningPour(org, user, projet, "2027-01-04", [1, 2, 3, 4, 5]);
    expect((await ligne(b)).fin).toBe("2027-01-13");
  });

  it("relève l'avancement et l'historise une fois par jour", async () => {
    await reglerPlanningPour(org, user, projet, "2026-01-05", [1, 2, 3, 4, 5, 6]);
    await avancerLignePour(org, user, projet, a, { avancement: 50, debutReel: null, finReelle: null });
    await avancerLignePour(org, user, projet, a, { avancement: 100, debutReel: null, finReelle: null });
    expect((await ligne(a)).ligne).toMatchObject({ avancement: 100, finReelle: jour });
    const releves = await db.select().from(relevesPlanning).where(eq(relevesPlanning.projetId, projet));
    expect(releves).toHaveLength(1);
    expect(releves[0].avancementBp).toBe((await lire()).calcul.avancement * 100);
    await expect(avancerLignePour(org, user, projet, phase, { avancement: 10, debutReel: null, finReelle: null })).rejects.toThrow(/phase/);
  });

  it("supprime une phase avec ses tâches et leurs liens", async () => {
    expect(await supprimerLignePour(org, user, projet, phase)).toEqual({ retirees: 3 });
    expect((await lire()).calcul.lignes).toHaveLength(0);
    expect(await db.select().from(liensPlanning).where(eq(liensPlanning.projetId, projet))).toHaveLength(0);
    expect(await db.select().from(lignesPlanning).where(eq(lignesPlanning.projetId, projet))).not.toHaveLength(0);
  });

  it("bâtit un planning depuis le DQE, puis fait l'aller-retour MS Project", async () => {
    await expect(genererDepuisDqePour(org, user, projet, false)).rejects.toThrow(/vide/);
    for (const [lot, designation] of [["fondations", "Semelles"], ["gros_oeuvre", "Poteaux"], ["gros_oeuvre", "Dalles"]])
      await ajouterPostePour(org, user, projet, { source: "libre", lot, designation, unite: "m3", quantiteMilliemes: 10_000, prixUnitaire: 100_000 });
    expect(await genererDepuisDqePour(org, user, projet, false)).toEqual({ taches: 3 });
    await expect(genererDepuisDqePour(org, user, projet, false)).rejects.toThrow(/Remplacer/);
    const avant = await lire();
    expect(avant.calcul.lignes.map((l) => l.numero)).toEqual(["1", "1.1", "2", "2.1", "2.2"]);
    expect(avant.calcul.lignes[2].cout).toBe(2_000_000);

    const membre = newId();
    await db.insert(membresProjet).values({ id: membre, organizationId: org, projetId: projet, role: "agent", origine: "externe", nom: "Chef d'équipe" });
    const xml = ecrireMspdi({
      nom: "Villas",
      planning: avant.calcul,
      liens: avant.liens,
      affectations: [{ ligneId: avant.calcul.lignes[1].ligne.id, membreId: null, nom: "Chef d'équipe", charge: 100 }],
      notes: new Map(),
      debut: avant.debut,
      joursOuvres: avant.joursOuvres,
      feries: avant.feries,
    });
    expect(await importerPlanningPour(org, user, projet, lireMspdi(xml, jour), true)).toEqual({ lignes: 5 });
    const suite = await lire();
    expect(suite.calcul.lignes.map((l) => [l.numero, l.ligne.titre, l.debut, l.fin, l.cout])).toEqual(avant.calcul.lignes.map((l) => [l.numero, l.ligne.titre, l.debut, l.fin, l.cout]));
    // Une ressource du même nom qu'un membre de l'équipe est ce membre.
    expect(suite.affectations).toEqual([{ ligneId: suite.calcul.lignes[1].ligne.id, membreId: membre, nom: "Chef d'équipe", charge: 100 }]);
  });

  it("ne bouge plus quand le projet est annulé", async () => {
    await db.update(projets).set({ statut: "annule" }).where(eq(projets.id, projet));
    await expect(creer(saisie("Trop tard"))).rejects.toThrow(/annulé/);
  });
});
