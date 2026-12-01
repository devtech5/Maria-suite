import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { creerSalariePour } from "@/modules/personnes/creation";
import { employees } from "@/modules/personnes/schema";
import { jourLocal } from "@/modules/presences/calcul";
import {
  ajusterSoldePour,
  annulerCongePour,
  deciderCongePour,
  demanderCongePour,
  modifierCongePour,
  modifierPointagePour,
  pointerManuellementPour,
  proposerFeriesPour,
  reglagesDe,
  salarieDuCompte,
  supprimerCongePour,
  supprimerPointagePour,
} from "@/modules/presences/creation";
import { pointerPresence } from "@/modules/presences/pointage";
import { listerConges, presencesDuJour, registre, soldesConges } from "@/modules/presences/requetes";
import { conges, presences } from "@/modules/presences/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
});
afterAll(async () => fermer());

describe("présences en base", () => {
  it("pointe automatiquement le compte, une ligne par jour, rattachée à sa fiche", async () => {
    const caissiere = newId();
    await db.insert(users).values({ id: caissiere, fullName: "Adjoua Caissière", email: `${caissiere}@exemple.test` });
    const { id: fiche } = await creerSalariePour(org, { nom: "Adjoua Yao", poste: "Caissière", debut: "2026-01-05", salaireBase: 120_000 }, user);
    await db.update(employees).set({ userId: caissiere }).where(eq(employees.id, fiche));

    await pointerPresence(org, caissiere);
    await pointerPresence(org, caissiere); // le second appel, rapproché, ne crée rien
    await pointerPresence(org, user); // l'exploitant, sans fiche collaborateur

    const jour = jourLocal(new Date());
    const lignes = await db.select().from(presences).where(and(eq(presences.organizationId, org), eq(presences.jour, jour)));
    expect(lignes).toHaveLength(2);
    const sienne = lignes.find((l) => l.userId === caissiere)!;
    expect(sienne.employeeId).toBe(fiche);
    expect(sienne.source).toBe("automatique");

    const jourNoms = (await presencesDuJour(org, jour, "Africa/Abidjan")).map((p) => p.nom).sort();
    expect(jourNoms).toEqual(["Adjoua Yao", "Exploitant"]);
    expect(await salarieDuCompte(org, caissiere)).toMatchObject({ id: fiche });
  });

  it("pointe à la main un collaborateur sans compte, puis corrige, motif obligatoire", async () => {
    const { id } = await creerSalariePour(org, { nom: "Koffi Magasinier", poste: "Magasinier", debut: "2026-01-05", salaireBase: 100_000 }, user);
    await expect(pointerManuellementPour(org, user, { employeeId: id, jour: "2026-10-05", arrivee: "08:00", depart: null, motif: "" })).rejects.toThrow(/motif/);
    await expect(pointerManuellementPour(org, user, { employeeId: id, jour: "2026-10-05", arrivee: "17:00", depart: "08:00", motif: "Oubli" })).rejects.toThrow(/précéder/);

    await pointerManuellementPour(org, user, { employeeId: id, jour: "2026-10-05", arrivee: "08:40", depart: "17:00", motif: "Sans compte" });
    await pointerManuellementPour(org, user, { employeeId: id, jour: "2026-10-05", arrivee: "07:55", depart: "17:00", motif: "Heure corrigée" });
    const lignes = await db.select().from(presences).where(and(eq(presences.organizationId, org), eq(presences.employeeId, id)));
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ source: "manuel", motif: "Heure corrigée", userId: null });
    expect(lignes[0].arrivee.toISOString()).toBe("2026-10-05T07:55:00.000Z");

    const r = await reglagesDe(org);
    const { lignes: reg } = await registre(org, "2026-10-01", "2026-10-07", r, "2026-10-07", "12:00");
    const koffi = reg.find((l) => l.salarie.id === id)!;
    expect(koffi.jours[4]).toMatchObject({ etat: "present", arrivee: "07:55", retard: 0 });
    expect(koffi.jours[3]).toEqual({ etat: "repos" }); // dimanche 4
    expect(koffi.jours[0]).toEqual({ etat: "absent" }); // jeudi 1er, rien
  });

  it("congés : demande, solde, chevauchement, décision, annulation, reprise", async () => {
    const { id } = await creerSalariePour(org, { nom: "Awa Comptable", poste: "Comptable", debut: "2025-10-01", salaireBase: 300_000 }, user);
    const r = await reglagesDe(org);
    expect(r.congesCentiemesParMois).toBe(220);
    expect(r.verifie).toBe(false);
    expect(await proposerFeriesPour(org, user, 2026)).toBe(10);
    expect(await proposerFeriesPour(org, user, 2026)).toBe(0);

    // Au 6 octobre 2026 : 12 mois de service, 26,4 jours acquis.
    const [avant] = await soldesConges(org, r, "2026-10-06", [id]);
    expect(avant).toMatchObject({ acquis: 2640, solde: 2640, enAttente: 0 });

    // Du lundi 2 au samedi 14 novembre : 12 jours ouvrables, moins le férié du dimanche 1er (hors période).
    const demande = await demanderCongePour(org, user, { employeeId: id, nature: "paye", debut: "2026-11-02", fin: "2026-11-14", debutDemi: false, finDemi: false, motif: null }, { accorder: false, soldeApresDemandes: avant.apresDemandes });
    expect(demande.numero).toMatch(/^CONG-2026-00001$/);
    expect(demande.jours).toBe(1200);

    await expect(
      demanderCongePour(org, user, { employeeId: id, nature: "maladie", debut: "2026-11-10", fin: "2026-11-11", debutDemi: false, finDemi: false, motif: null }, { accorder: true }),
    ).rejects.toThrow(/chevauche/);

    // La Journée nationale de la paix (dimanche 15) n'entre pas ; au-delà du solde, refusé.
    await expect(
      demanderCongePour(org, user, { employeeId: id, nature: "paye", debut: "2026-12-01", fin: "2026-12-31", debutDemi: false, finDemi: false, motif: null }, { accorder: false, soldeApresDemandes: 1440 }),
    ).rejects.toThrow(/Solde insuffisant/);

    const [enAttente] = await soldesConges(org, r, "2026-10-06", [id]);
    expect(enAttente).toMatchObject({ solde: 2640, enAttente: 1200, apresDemandes: 1440 });

    await expect(deciderCongePour(org, user, demande.id, "refuse", "")).rejects.toThrow(/pourquoi/);
    await deciderCongePour(org, user, demande.id, "approuve", null);
    await expect(deciderCongePour(org, user, demande.id, "approuve", null)).rejects.toThrow(/déjà/);
    const [apres] = await soldesConges(org, r, "2026-10-06", [id]);
    expect(apres).toMatchObject({ pris: 1200, solde: 1440, enAttente: 0 });

    const { lignes } = await registre(org, "2026-11-01", "2026-11-03", r, "2026-11-03", "12:00");
    const awa = lignes.find((l) => l.salarie.id === id)!;
    expect(awa.jours[0]).toEqual({ etat: "ferie", libelle: "Toussaint" });
    expect(awa.jours[1]).toEqual({ etat: "conge", nature: "paye" });

    await annulerCongePour(org, user, demande.id, true, "2026-10-06");
    const [annule] = await soldesConges(org, r, "2026-10-06", [id]);
    expect(annule.solde).toBe(2640);

    // Reprise : le vrai solde au 1er juillet, puis l'acquis repart de là.
    await ajusterSoldePour(org, user, { employeeId: id, jour: "2026-07-01", motif: "reprise", centiemes: 500, note: "Solde papier" });
    await ajusterSoldePour(org, user, { employeeId: id, jour: "2026-09-01", motif: "majoration", centiemes: 100, note: "Ancienneté" });
    const [repris] = await soldesConges(org, r, "2026-10-06", [id]);
    expect(repris).toMatchObject({ depuis: "2026-07-01", acquis: 660, solde: 500 + 660 + 100 });
  });

  it("congés : modifier un congé en cours, même accordé, recompte les jours et le solde, trace avant et après", async () => {
    const { id } = await creerSalariePour(org, { nom: "Yao Magasinier", poste: "Magasinier", debut: "2025-10-01", salaireBase: 200_000 }, user);
    const r = await reglagesDe(org);
    const [depart] = await soldesConges(org, r, "2026-10-06", [id]);
    const vide = { debutDemi: false, finDemi: false, motif: null };

    // Accordé d'office : lundi 7 au samedi 12 décembre, 6 jours ouvrables.
    const c = await demanderCongePour(org, user, { employeeId: id, nature: "paye", debut: "2026-12-07", fin: "2026-12-12", ...vide }, { accorder: true });
    const voisin = await demanderCongePour(org, user, { employeeId: id, nature: "maladie", debut: "2026-12-14", fin: "2026-12-15", ...vide }, { accorder: false });
    expect((await soldesConges(org, r, "2026-10-06", [id]))[0].pris).toBe(depart.pris + 600);

    // Une période qui chevauche un autre congé est refusée ; la sienne ne le gêne pas.
    await expect(modifierCongePour(org, user, c.id, { nature: "paye", debut: "2026-12-07", fin: "2026-12-14", ...vide })).rejects.toThrow(voisin.numero);
    await expect(modifierCongePour(org, user, c.id, { nature: "paye", debut: "2026-12-12", fin: "2026-12-07", ...vide })).rejects.toThrow(/précède/);

    // Raccourci au mardi 8, retour l'après-midi du vendredi 11 : 3,5 jours ; le numéro et la décision restent.
    const m = await modifierCongePour(org, user, c.id, { nature: "paye", debut: "2026-12-08", fin: "2026-12-11", debutDemi: false, finDemi: true, motif: "Retour anticipé" });
    expect(m).toMatchObject({ numero: c.numero, jours: 350 });
    const [lu] = await db.select().from(conges).where(eq(conges.id, c.id));
    expect(lu).toMatchObject({ statut: "approuve", joursCentiemes: 350, finDemi: true, motif: "Retour anticipé", version: 2 });
    expect((await soldesConges(org, r, "2026-10-06", [id]))[0].pris).toBe(depart.pris + 350);

    // Passé en récupération : il n'entame plus le solde.
    await modifierCongePour(org, user, c.id, { nature: "recuperation", debut: "2026-12-08", fin: "2026-12-11", ...vide });
    expect((await soldesConges(org, r, "2026-10-06", [id]))[0].pris).toBe(depart.pris);

    // En attente, il reste à décider ; annulé, il ne se modifie plus.
    await modifierCongePour(org, user, voisin.id, { nature: "maladie", debut: "2026-12-14", fin: "2026-12-16", ...vide });
    const [attente] = await db.select().from(conges).where(eq(conges.id, voisin.id));
    expect(attente).toMatchObject({ statut: "demande", joursCentiemes: 300 });
    await annulerCongePour(org, user, voisin.id, true, "2026-10-06");
    await expect(modifierCongePour(org, user, voisin.id, { nature: "maladie", debut: "2026-12-14", fin: "2026-12-16", ...vide })).rejects.toThrow(/supprimez/);

    const traces = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, c.id), eq(auditLogs.action, "conge.modifier")));
    expect(traces).toHaveLength(2);
    expect(traces.some((t) => (t.before as { joursCentiemes: number }).joursCentiemes === 600 && (t.after as { joursCentiemes: number }).joursCentiemes === 350)).toBe(true);
  });

  it("congés : supprimer, quel que soit le statut, sort des listes, du registre et du solde ; le numéro n'est pas réattribué", async () => {
    const { id } = await creerSalariePour(org, { nom: "Ama Standardiste", poste: "Standardiste", debut: "2025-10-01", salaireBase: 180_000 }, user);
    const r = await reglagesDe(org);
    const [depart] = await soldesConges(org, r, "2026-10-06", [id]);
    const c = await demanderCongePour(org, user, { employeeId: id, nature: "paye", debut: "2026-12-21", fin: "2026-12-22", debutDemi: false, finDemi: false, motif: null }, { accorder: true });
    expect((await soldesConges(org, r, "2026-10-06", [id]))[0].pris).toBe(depart.pris + 200);

    expect(await supprimerCongePour(org, user, c.id)).toMatchObject({ numero: c.numero, statut: "approuve" });
    expect((await listerConges(org, { employeeId: id })).map((l) => l.id)).not.toContain(c.id);
    expect((await soldesConges(org, r, "2026-10-06", [id]))[0].pris).toBe(depart.pris);
    const { lignes } = await registre(org, "2026-12-21", "2026-12-22", r, "2026-12-01", "12:00");
    expect(lignes.find((l) => l.salarie.id === id)!.jours.every((j) => j.etat !== "conge")).toBe(true);
    await expect(supprimerCongePour(org, user, c.id)).rejects.toThrow(/introuvable/);

    const [corbeille] = await db.select().from(conges).where(eq(conges.id, c.id));
    expect(corbeille.deletedAt).not.toBeNull();
    const nouveau = await demanderCongePour(org, user, { employeeId: id, nature: "paye", debut: "2026-12-21", fin: "2026-12-22", debutDemi: false, finDemi: false, motif: null }, { accorder: false });
    expect(nouveau.numero).not.toBe(c.numero);
    const [trace] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, c.id), eq(auditLogs.action, "conge.supprimer")));
    expect(trace.before).toMatchObject({ numero: c.numero, statut: "approuve" });
  });

  it("pointages : corriger les heures, motivé et tracé ; supprimer, sans que le pointage automatique ne le rétablisse", async () => {
    const compte = newId();
    await db.insert(users).values({ id: compte, fullName: "Brou Chauffeur", email: `${compte}@exemple.test` });
    const { id: fiche } = await creerSalariePour(org, { nom: "Brou Kouassi", poste: "Chauffeur", debut: "2026-01-05", salaireBase: 110_000 }, user);
    await db.update(employees).set({ userId: compte }).where(eq(employees.id, fiche));
    await pointerManuellementPour(org, user, { employeeId: fiche, jour: "2026-10-06", arrivee: "08:40", depart: null, motif: "Oubli" });
    const [ligne] = await db.select().from(presences).where(and(eq(presences.organizationId, org), eq(presences.employeeId, fiche)));

    await expect(modifierPointagePour(org, user, ligne.id, { arrivee: "08:00", depart: "17:00", motif: "" })).rejects.toThrow(/motif/);
    await expect(modifierPointagePour(org, user, ligne.id, { arrivee: "17:00", depart: "08:00", motif: "Erreur" })).rejects.toThrow(/précéder/);
    const m = await modifierPointagePour(org, user, ligne.id, { arrivee: "07:58", depart: "17:05", motif: "Badge oublié" });
    expect(m).toMatchObject({ jour: "2026-10-06", nom: "Brou Kouassi", userIdPointe: compte });
    const [corrigee] = await db.select().from(presences).where(eq(presences.id, ligne.id));
    expect(corrigee).toMatchObject({ source: "manuel", motif: "Badge oublié", corrigeParUserId: user, version: 2, jour: "2026-10-06" });
    expect(corrigee.arrivee.toISOString()).toBe("2026-10-06T07:58:00.000Z");
    expect(corrigee.derniereActivite.toISOString()).toBe("2026-10-06T17:05:00.000Z");
    const [trace] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, ligne.id), eq(auditLogs.action, "presence.modifier")));
    expect(trace.before).toMatchObject({ arrivee: "08:40", depart: null });
    expect(trace.after).toMatchObject({ arrivee: "07:58", depart: "17:05" });

    // Supprimer exige un motif ; la journée redevient « absent ».
    await expect(supprimerPointagePour(org, user, ligne.id, "")).rejects.toThrow(/pourquoi/);
    await supprimerPointagePour(org, user, ligne.id, "Pointé par erreur");
    const r = await reglagesDe(org);
    const { lignes } = await registre(org, "2026-10-06", "2026-10-06", r, "2026-10-07", "12:00");
    expect(lignes.find((l) => l.salarie.id === fiche)!.jours[0]).toEqual({ etat: "absent" });
    await expect(modifierPointagePour(org, user, ligne.id, { arrivee: "08:00", depart: null, motif: "Retour" })).rejects.toThrow(/introuvable/);

    // Aujourd'hui : supprimé, le pointage automatique ne le fait pas renaître ; un pointage à la main, si.
    const jour = jourLocal(new Date());
    await pointerPresence(org, compte);
    const [duJour] = await db.select().from(presences).where(and(eq(presences.employeeId, fiche), eq(presences.jour, jour)));
    await supprimerPointagePour(org, user, duJour.id, "Connexion un jour de repos");
    await db.update(presences).set({ derniereActivite: duJour.arrivee }).where(eq(presences.id, duJour.id));
    await pointerPresence(org, compte);
    expect((await presencesDuJour(org, jour, "Africa/Abidjan")).some((p) => p.employeeId === fiche)).toBe(false);
    await pointerManuellementPour(org, user, { employeeId: fiche, jour, arrivee: "00:00", depart: null, motif: "Rétabli" });
    expect((await presencesDuJour(org, jour, "Africa/Abidjan")).some((p) => p.employeeId === fiche)).toBe(true);
  });
});
